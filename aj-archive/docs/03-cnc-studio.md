# 03 — AJ CNC Machining Studio PRO (reverse-engineered spec)

> Scope: the CNC machining editor / simulator / exporter of the "AJ STUDIO PRO" SketchUp extension
> (Ruby module `AJCabinetProductionSystem`, CNC build constant `CNC_STUDIO_BUILD = '1.8.2'`).
> Purpose: enough detail to re-implement the feature set in a web app and a Windows app.
>
> All paths below are relative to `aj-archive/source/`. Short aliases:
> - `cnc.rb` = `modules/armendi_cabinet_studio_pro/aj_cnc_studio/main.rb` (4610 lines, some lines are huge embedded JSON)
> - `cnc.html` = `modules/armendi_cabinet_studio_pro/aj_cnc_studio/ui/index.html` (CNC Studio UI, ES5, one IIFE)
> - `hub.html` = `modules/armendi_cabinet_studio_pro/aj_cnc_studio/ui/machines.html` (CNC Machine Hub UI)
> - `pro.rb` = `modules/armendi_cabinet_studio_pro/main.rb` (menu / toolbar wiring)
> - `cab.rb` = `modules/armendi_cabinet_studio_pro/aj_cabinet/main.rb` (cabinet engine, front models, saw export)
> - Reports: root `AJ_CNC_*_REPORT_v*.md`, `AJ_CNC_*_VALIDATION_v*.json`, `CHANGELOG_v1_6_*` … `CHANGELOG_v1_8_10_*`

---

## 1. Overview

### 1.1 What it is
A per-panel machining editor that attaches CNC operations ("AJ-CNC-IR", schema `AJ-CNC-IR/1.0`) to the real
SketchUp part entities of AJ cabinets, auto-generates the standard carcass machining (System 32 shelf rows,
mechanism-linked hinges, linked Minifix 3/3 connectors, back-panel grooves, GOLA notches, decorative front
toolpaths), validates them against a machine profile, simulates them (2D, 3D panel, ATC / fixed drill bank
state machine) and exports a "safe" job package (AJ-CNC-IR JSON, DXF, per-face DXF, CSV, generic ISO G-code,
barcode map, production-control CSVs, manifest + SHA256). Proprietary native formats (MPR/MPRXE, CIX/BPP,
HOP, PGM/PGMX, TPA …) are listed but **always blocked** unless a postprocessor manifest is `MACHINE_TESTED`
with a verified generator adapter (no adapter exists in the code).

Design philosophy repeated in every report: *design-first, never guess*. Hinge sides are read from the real
mechanism, Minifix mates are found from real geometry contact, ambiguous panel matches are refused,
feed/RPM are never invented (`TOOL_RECIPE` / `MACHINE_DEFAULT`).

Workflow shown in UI (`cnc.html:136`): **PJESA → PUNIMI → POZICIONI → SIMULIMI → EKSPORTI**
("part → machining → position → simulation → export"); industrial flow text (`cnc.html` right column):
`DESIGN → PART ID/BARCODE → AJ-CNC-IR → PRODUCTION CONTROL/PRE-FLIGHT → MACHINE PROCESS QUEUE → SIMULATE → SAFE EXPORT → CAM/POSTPROCESSOR VERIFIED → MACHINE`.

### 1.2 Version lineage (from changelogs/reports)
| Build | Feature added |
|---|---|
| 1.0 (pkg 1.5.4) | HtmlDialog, AJ-CNC-IR on entities, Part ID + Code128 barcode, op editor, 2D sim, DXF/CSV/setup sheet export, Cut List merge |
| 1.1 / 1.5.5–1.5.6 | Workplace resolver (nested/group cabinets, geometry fallback), CNC Machine Hub (46 → 96 profiles), GOLA/LED/dado/rabbet…, AUTO/MANUAL face, tool library |
| 1.5.7 | Base64 boot payload (fix "0 CNC" race), ES5 UIs, cabinet part registry, 39 ops / 42 tools / 16 CAM |
| 1.5.8 | Panel 2D/3D, AUTO TOOL, AUTO PLAN, process simulator |
| 1.5.9 | Cabinet 3D CAD (world polygons ≤240/panel), Smart System32 on both sides, live per-hole drill sim |
| 1.6.0 | Mechanism-linked hinges, ATC magazine live sim, PLAY/PAUSE/STOP |
| 1.6.1 | Floating sim dock, Postprocessor Learning Lab |
| 1.6.2 | Boring-head presets (BH10/BH17L), gang drilling 5-at-once, persistent tool scheduling |
| 1.6.3 | Per-machine Fixed Drill Bank + ATC slot editor |
| 1.6.4 | Smart Minifix (3 linked ops), connector recipes, Front model → toolpaths (201 models) |
| 1.6.5 | Production Control (Data control, Machine process profile, Queue, Layer audit), preflight blocks export |
| 1.6.6 | Back groove follows long side, CAD MOVE handles, linked Minifix drag |
| 1.6.7 | Minifix by mouse (single/multi), snap, user presets, TrunCAD reference-folder import |
| 1.6.8 | Minifix design-first persistence + read-back, horizontal metadata |
| 1.6.9 | SIMPLE MODE default; AVANCUAR toggle |
| 1.7.0 | GOLA as real outer-profile notch (4 corners), extruded 3D panel with orbit |
| 1.7.1–1.7.3 | `entity_pid` identity everywhere, EDGE DETAIL, Minifix Health 3/3, toolbar icons |
| 1.8.0–1.8.2 | Industrial Feature Engine (feature metadata/recipes/audit), `AJ_CAM_PACKAGE` |
| 1.8.10 | **CNC gated**: toolbar/menu/launcher show "coming soon" message; engine files untouched |

### 1.3 Commands / entry points
| Entry | Purpose | Location |
|---|---|---|
| `require_relative 'aj_cnc_studio/main'` | loads CNC engine into the cabinet module | `pro.rb:13` |
| `open_cnc_machining_studio` | **currently gated**: shows message *"Ky opsion është në proces të zhvillimit dhe do të jetë aktiv në versionet e ardhshme."* | `pro.rb:996` |
| `cnc_toolbar_command` | `UI::Command 'CNC Machining'`, icons `cnc_machining_24/32/48.png`, fallback `aj_cnc_24/32.png`, `cnc_machining.svg` | `pro.rb:1167` |
| Toolbar item next to HOME | `tb.add_item(cnc_toolbar_command)` | `pro.rb:1311` |
| Menu `PRODHIM & OPTIMIZIM → AJ CNC Machining Studio — Editor / Barcode / Simulator` | same gate | `pro.rb:1279` |
| Context submenu `AJ CNC Machining Studio`, `CNC Front Generator` | gate / front editor | `pro.rb:1363`, `pro.rb:1362` |
| Launcher tile `cab_cnc_machining` | same gate | root `main.rb:88`, `main.rb:198` |
| `show_cnc_machining_studio` | the real CNC Studio dialog (1480×900, pref key `AJ_CNC_MACHINING_STUDIO_PRO_V6_165`) — not reachable while gated | `cnc.rb:2793` |
| `show_cnc_machine_hub` | CNC Machine Hub dialog (1120×760, pref key `AJ_CNC_MACHINE_HUB_V4_158`) | `cnc.rb:2666` |
| `show_cnc_front_editor` | "ARMENDI CNC FRONT GENERATOR PRO" (applies decorative front models to doors) | `cab.rb:11126` |
| `show_machine_export_center` | saw/panel-saw list export (separate from CNC) | `cab.rb:14969` |
| `cnc_merge_ops_into_rows!` | Cut List merges stored CNC ops into BOM rows | `cab.rb:13113` → `cnc.rb:852` |

**Boot pattern** (both CNC dialogs): Ruby reads the HTML, Base64-encodes the full JSON payload and replaces
the literal token `window.AJ_CNC_STUDIO_BOOT_B64='';` (`AJ_CNC_HUB_BOOT_B64` for hub) — `cnc_html_with_boot`
`cnc.rb:2297`. JS `decodeBoot()` → `CNC.load(d)`; then JS pings `cnc_ready` up to 20× every 150 ms
(`cnc.html:841`) and Ruby re-pushes the payload on `cnc_ready` and 150 ms after `show`.

### 1.4 CNC Studio dialog callbacks (JS → Ruby → JS)
All callbacks receive a JSON string; errors go to `CNC.fail(message)`.

| Callback | Ruby function | JS reply | Purpose |
|---|---|---|---|
| `cnc_ready`, `cnc_refresh` | `cnc_studio_payload` (`cnc.rb:1130`, wrapped `:4422`) | `CNC.load` | full payload |
| `cnc_apply` | `cnc_apply_operation` `:1286` | `CNC.applied` | create/replace op by `operation_id` |
| `cnc_delete` | `cnc_delete_operation` `:1307` | `CNC.applied` | delete op |
| `cnc_clear` | `cnc_clear_part` `:1320` | `CNC.applied` | remove all ops of a part |
| `cnc_scan` | `cnc_scan_barcode` `:1341` | `CNC.scanned` | find part by base or copy barcode |
| `cnc_focus` | `cnc_focus_part` `:1330` | `CNC.notice` | select + zoom cabinet in SketchUp |
| `cnc_select_from_sketchup` | `cnc_select_from_sketchup` `:1359` | `CNC.selectedFromSketchup` | map SketchUp selection → part |
| `cnc_head_setup_get` / `_save` | `cnc_load_head_setup` `:207` / `cnc_save_head_setup` `:214` | `headSetupLoaded` / `headSetupSaved` | fixed drill bank + ATC |
| `cnc_auto_plan` | `cnc_auto_plan_cabinet` `:1841` | `CNC.autoPlanResult` | preview/apply cabinet auto plan |
| `cnc_sync_hinges` | `cnc_sync_hinges` `:1919` | `CNC.hingeSyncResult` | hinges only |
| `cnc_system32` | `cnc_system32_cabinet` `:1470` | `CNC.system32Result` | paired side rows |
| `cnc_export_test` | `cnc_export_test_piece` `:1925` | `CNC.testExported` | 300×200×18 test package |
| `cnc_validate` | `cnc_validate_part` `:1954` | `CNC.validated` | validate all ops of part |
| `cnc_export` | `cnc_export_package` `:2193` (wrapped `:4567`) | `CNC.exported` | job package |
| `cnc_move_operation` | `cnc_move_operation` `:3668` | `CNC.movedOperation` | CAD drag |
| `cnc_smart_minifix` | `cnc_smart_minifix` `:3750` | `CNC.smartMinifixResult` | preview/apply connector set |
| `cnc_place_minifix_mouse` | `cnc_place_minifix_mouse` `:3721` | `CNC.mouseMinifixResult` | one connector per click |
| `cnc_minifix_health` | `cnc_minifix_health` `:3417` | `CNC.minifixHealthResult` | read-only 3/3 audit |
| `cnc_save_minifix_preset` | `cnc_save_connector_preset` `:3133` | `CNC.minifixPresetSaved` | user recipe |
| `cnc_front_model` | `cnc_front_model_apply` `:3952` | `CNC.frontModelResult` | front toolpaths |
| `cnc_production_control_get` / `cnc_production_profile_save` | `cnc_production_control_payload` `:4291` / `cnc_save_process_profile` `:4106` | `CNC.productionLoaded` | production control |
| `cnc_industrial_recipe` | `cnc_industrial_recipe` `:4430` | `CNC.industrialRecipeResult` | v1.8 recipes |
| `cnc_industrial_audit` | `cnc_industrial_audit` `:4512` | `CNC.industrialAuditResult` | v1.8 audit |
| `cnc_open_machine_export` / `cnc_open_postprocessor_lab` | `show_cnc_machine_hub` (+ `HUB.setTab('post')` after 0.12 s) | — | open hub |

Ruby → JS pushes from the hub: `CNC.setMachine(id)`, `CNC.setCam(id)`.

### 1.5 Machine Hub callbacks (`cnc.rb:2679–2783`, UI `hub.html`)
Tabs: **CNC MAKINAT**, **CAM / PROGRAMET**, **POSTPROCESSOR LEARNING LAB**.
`cnc_machine_hub_ready` (→`HUB.load`), `cnc_machine_hub_select` (→`HUB.selected`, pushes to studio),
`cnc_machine_hub_select_cam`, `cnc_post_refresh`, `cnc_post_import`, `cnc_post_import_truncad_folder`,
`cnc_post_relearn`, `cnc_post_delete`, `cnc_post_clear`, `cnc_post_mark`, `cnc_post_open_folder`,
`cnc_post_export_test` (→`HUB.testGenerated`); all post replies → `HUB.postLoaded(payload)` / `HUB.postError`.

### 1.6 Related dialogs in `aj_cabinet/ui`
- `cnc_front_editor.html` — "ARMENDI CNC FRONT GENERATOR PRO". Callbacks `bootCncFront`, `applyCncFront`,
  `removeCncFront` (`cab.rb:11142–11152`, `apply_cnc_front_model :11093`, `remove_cnc_front_model :11111`).
  Scope selector KORPUSI AKTUAL / KREJT DIZAJNI, family filter, model grid with SVG previews. Applying writes
  `cnc_model_code`, `cnc_model_name`, `cnc_generator`, `cnc_front_width_mm`, `cnc_front_height_mm`,
  `cnc_toolpath_mode` (`INDUSTRIAL_PROFILE_PANEL_AND_GROOVE`), `cnc_groove_depth_mm`, `cnc_front_face_mode`,
  `cnc_cut_count`, `cnc_profile_passes`, `cnc_adaptive_pitch`, `cnc_pattern_repeat_json`, `cnc_panel_border_mm`,
  `cnc_panel_depth_mm` onto the front entity (PART_DICT) — CNC Studio reads them via `cnc_front_cnc_metadata` `cnc.rb:3165`.
- `machine_export.html` — "ARMENDI MACHINE EXPORT — LISTA PËR SHARRË" (saw cut lists, NOT CNC machining).
  Callbacks `mx_ready/refresh/generate/convert/learn_sample/template_status/template_delete/template_clear/template_relearn/template_tested` (`cab.rb:14978–15051`).
  34 `MACHINE_EXPORT_PROFILES` (`cab.rb:35`, e.g. `generic_beam`, `homag_cutrite` PTX V1.16). CSV columns
  (`cab.rb:16837`): `POSITION CABINET BARCODE_PREFIX PART_CODE PART_NAME MATERIAL DECOR LENGTH WIDTH THICKNESS QTY [GRAIN ROTATE_ALLOWED] [EDGE_TOP EDGE_BOTTOM EDGE_LEFT EDGE_RIGHT EDGE_MATERIAL EDGE_THICKNESS] SHEET_LENGTH SHEET_WIDTH KERF TRIM UNITS MACHINE_PROFILE`,
  delimiter `;`/`,`/TAB, CRLF, mm|inch, decimal comma option; sample-learning template manager with "MACHINE TESTED" mark.
  (Documented in detail elsewhere; it shares the "learn from real sample, never fabricate native" pattern.)

---

## 2. Machining model

### 2.1 Part discovery and identity
- **Cabinets**: `cnc_workspace_cabinets` `cnc.rb:564` = `model_cabinet_instances` (AJ native) ∪ recursive scan
  of model entities for *explicit cabinets* (`aj_component` attr, or `code` + one of `source/cabinet_type/category/part_count>0`)
  or *fallback cabinets* (container with ≥2 part entities). De-dup by persistent id.
- **Part entities**: child Group/ComponentInstance carrying PART_DICT `code` or `role` (`cnc_part_marker?`); nested
  explicit cabinets are not flattened (`cnc.rb:537`).
- **Rows**: production rows from `dynamic_parts_for(inst)` (+`production_material_truth_rows`); fallback = geometry rows
  (`cnc_geometry_part_row` `:867`; code `WP-<persistent_id>` if missing; L/W/T from `cut_*_mm` attrs or sorted bbox
  dims, L≥W≥T). Last resort: `cut_list_data['rows']`. Rows with `nestable==false` (hardware) are dropped.
- **Row → physical entity** (`cnc_row_entity` `:660`): (1) `entity_pid`; (2) exact unique code; (3) conservative
  score `dim = min(|ΔL|+|ΔW|, |ΔL−W|+|ΔW−L|) + 3·|ΔT|` + 50 role-mismatch + 4 name-mismatch; reject if best dim>2.5 mm
  or 2nd candidate within 0.25. Ambiguity ⇒ no entity (falls back to cabinet registry).
- **Identity key**: `[pid,'ENTITY',entity_pid]` else `[pid,'REGISTRY', registry_key]` (`:710`);
  registry key `ENTITY-<ep>` or `"<code>|<normrole>|<L>x<W>x<T>"` (rounded 3) (`:718`), with migration from legacy code-only keys.
- **Part ID**: `AJP-` + SHA1(`project_id|cabinet_pid|code|entity_pid`)[0,16].upcase, stored in `AJ_CNC_IR.part_id` (`:729`).
  Registry parts: SHA1(`project_id|pid|key|L|W|T`).
- **Barcode** (`cab.rb:8639`): base `AJC-` + SHA1(`project_id|position|cabinet|code`)[0,12].upcase; per physical copy
  `<base>-C01…`. Code128-B rendering in `cab.rb:8650`. `cnc_scan_barcode` accepts base or copy codes.
- **Duplicate codes**: `cnc_find_row` (`:1272`) refuses to pick when ≥2 rows share a code and no `entity_pid` is supplied.

### 2.2 Persistence
| Store | Key / location | Content |
|---|---|---|
| Part entity attribute dict `AJ_CNC_IR` | `schema`, `operations_json` (array), `revision` (++ each write), `updated_at`, `part_id` | primary op storage (`cnc_write_operations` `:772`) |
| Cabinet instance dict `AJ_CNC_IR` | `part_registry_json` = `{registry_key: {part_id, operations[], revision, updated_at}}`, `registry_updated_at` | for BOM rows with no physical child entity (`:746`) |
| SketchUp prefs `AJ_CNC_MACHINE_HEAD_SETUP_V1` | key = machine_id | head setup JSON (`:115`) |
| SketchUp prefs `AJ_CNC_PRODUCTION_CONTROL_V165` | key `PROFILE_<machine_id>` | production profile JSON (`:3979`) |
| `%APPDATA%/AJ_STUDIO_PRO/CNC_Postprocessor_Lab/<machine>/profile.json` + `samples/` | per machine | learning lab manifest + byte copies (`:2328`) |
| `%APPDATA%/AJ_STUDIO_PRO/CNC_Connector_Presets/minifix_user_recipes.json` | — | user Minifix recipes (`:3099`) |

Every write is wrapped in `model.start_operation(... , true)` / `commit_operation` (one undo step; abort on error).

### 2.3 Panel coordinate system and face naming
- Panel-local 2D: **X along length L** (longest planar dim), **Y along width W**, **T thickness**; origin = lower-left
  corner of the TOP face. UI 2D draws X right, Y up (`sy = y0 + ph − y·s`, `cnc.html:557–559`).
- Faces: `TOP`, `BOTTOM` (large faces), edges `LEFT` (X=0), `RIGHT` (X=L), `FRONT` (Y=0), `BACK` (Y=W). `AUTO` = resolved at build time.
- **Edge-face op coordinates**: `x_mm` = position *along the edge* (LEFT/RIGHT span = W, FRONT/BACK span = L);
  `y_mm` = position *in the thickness* (T/2 for centred bores). Face DXF sheets are `W×T` (LEFT/RIGHT) and `L×T` (FRONT/BACK) (`cnc.rb:2073`).
- **Physical basis** (`cnc_basis_for_row` `:3205`): from the entity definition bbox: `t_axis` = smallest dim, `u_axis` =
  largest planar, `v_axis` = other; local point = `mins + (u,v,t)`, transformed by the world transform. Inverse
  `cnc_world_to_part_uv` returns `{x_mm:u, y_mm:v, t_mm, face: TOP if |t−T| < |t| else BOTTOM}`.
- **Interior face** of a side (`cnc_system32_interior_face` `:1411`): compare world positions of the two thickness-face
  centres with the centroid of all cabinet part corners; the closer one is the interior (`TOP`/`BOTTOM`) — method tag `WORLD_CABINET_CENTER`.
- Cabinet 3D scene: world-space box corners (8) + up to 240 face polygons per part in mm (`:1089`).

### 2.4 Operation kinds and common fields
Kinds: `DRILL` (points = `count` holes from `(x,y)` stepping `pitch_mm` along `axis`), `LINE` (start `x,y`, `length_mm`
along `axis`, `width_mm`), `RECT` (`x,y` lower-left, `width_mm`×`height_mm`), `ARC` (centre, `radius_mm`, start/end deg),
`CONTOUR` (panel outline / user contour), `PATH` (`path_points[[x,y]…]`, `closed`, `tool_strategy`, `start_depth_mm`).

Point expansion (`cnc_expand_points` `:1179`): `count∈[1,500]`; `axis=='X' ? [x+i·p, y] : [x, y+i·p]`.

Builder (`cnc_build_operation_for_row` `:426` + industrial wrapper `:4409`): merge `CNC_OPERATION_DEFAULTS[type]` with request;
normalize `side_mode` (AUTO default), `position_mode` (MANUAL default); AUTO face; AUTO position; ids
`OP-<12 hex>` and `FT-<10 hex>`; `part_id`, `barcode`, `revision=rec.revision+1`, `source`, timestamps; numeric coercion;
`tool_mode` AUTO ⇒ `cnc_auto_tool_for`, and `machine_tool_id` defaults to `tool_id`; attach `tool` object; validate.
v1.8 adds `feature_family`, `feature_recipe_id`, `manufacturing_class`, `part_entity_pid`,
`setup_group` (`FACE_TOP|FACE_BOTTOM|EDGE_<face>`), `feature_engine:'AJ_INDUSTRIAL_FEATURE_ENGINE/1.0'`.

### 2.5 Operation catalog (`CNC_OPERATION_DEFAULTS`, `cnc.rb:36` + `:3071`) — 42 types
Columns: kind · default tool · Ø or W×H · depth · x,y · count/pitch/axis · notes. Category in brackets (Albanian UI group).

| Type | Label (sq) | Kind | Tool | Ø / size | Depth | x,y | count·pitch·axis | Notes |
|---|---|---|---|---|---|---|---|---|
| DRILL | Vrima e vetme [SHPIME] | DRILL | DRILL_5 | Ø5 | 12 | 37,37 | 1·32·Y | |
| DRILL_PATTERN | Pattern vrimash | DRILL | DRILL_5 | Ø5 | 12 | 37,64 | 6·32·Y | |
| SHELF_LINE | Vrima raftesh | DRILL | DRILL_5 | Ø5 | 12 | 37,64 | 8·32·Y | position AUTO |
| SYSTEM32 | System 32 | DRILL | DRILL_5 | Ø5 | 12 | 37,32 | 12·32·Y | position AUTO |
| HORIZONTAL_DRILL | Shpim horizontal / edge | DRILL | H_DRILL_5 | Ø5 | 30 | 64,9 | 1·32·X | face AUTO |
| THROUGH_DRILL | Vrima kaluese | DRILL | DRILL_5 | Ø5 | 18 | 37,37 | 1 | `through:true` |
| COUNTERSINK | Countersink | DRILL | COUNTERSINK_90 | Ø12 | 3 | 37,37 | 1 | |
| COUNTERBORE | Counterbore | DRILL | COUNTERBORE_15 | Ø15 | 6 | 37,37 | 1 | |
| MINIFIX_CAM | Minifix — ekscentrik [LIDHJE] | DRILL | DRILL_15 | Ø15 | 12.5 | 34,37 | 2·320·Y | DEMO_UNVERIFIED |
| MINIFIX_DOWEL | Minifix — shpim horizontal EDGE | DRILL | DRILL_8 | Ø8 | 34 | 37,9 | 2·320·Y | face AUTO |
| MINIFIX_BOLT_PILOT | Minifix — vrima e boltit në panelin çift | DRILL | DRILL_5 | Ø5 | 11.5 | 37,100 | 1 | added v1.6.4 |
| DOWEL | Kunj druri / dowel | DRILL | DRILL_8 | Ø8 | 30 | 50,9 | 2·320 | face AUTO |
| CONFIRMAT | Confirmat | DRILL | DRILL_5 | Ø5 | 40 | 50,9 | 2·320 | face AUTO |
| RAFIX | Rafix / connector | DRILL | CUSTOM | Ø20 | 13 | 30,37 | 2·320 | DEMO |
| CABINEO | Cabineo pocket / drill | RECT | ENDMILL_6 | 12×35 | 12 | 25,25 | — | DEMO |
| CLAMEX | Clamex / P-System slot | LINE | SLOT_4 | W4 L40 | 14 | 50,50 | axis X | DEMO |
| HINGE_CUP | Bagllamë — kupa [HARDWARE] | DRILL | HINGE_35 | Ø35 | 12.5 | 22.5,100 | 2·500·Y | position AUTO |
| HINGE_PLATE | Bagllamë — baza | DRILL | DRILL_5 | Ø5 | 12 | 37,100 | 2·500·Y | position AUTO |
| DRAWER_RUNNER | Vrima shinash sirtari | DRILL | DRILL_5 | Ø5 | 12 | 37,64 | 4·32·X | |
| HANDLE_DRILL | Vrima doreze | DRILL | DRILL_5 | Ø5 | 18 | 50,50 | 2·160·X | |
| GROOVE | Kanal custom [FREZIME] | LINE | ENDMILL_4 | W4 L400 | 8 | 10,10 | axis Y | |
| BACK_GROOVE | Kanal shpina — LONG SIDE | LINE | ENDMILL_4 | W4 L400 | 8 | 5,10 | axis X | `reference_edge:AUTO_REAR_LONG_EDGE`, `rear_offset_mm:10`, `end_clearance_mm:5` |
| LED_SLOT | Kanal LED | LINE | ENDMILL_6 | W17 L400 | 8 | 20,20 | Y | |
| GOLA_NOTCH | GOLA ansore — profil i jashtëm [GOLA] | RECT | ENDMILL_6 | 25×45 | 18 | 0,0 | — | `gola_profile`, `gola_corner:TOP_LEFT`, `notch_depth_mm:25`, `notch_height_mm:45`, through, side MANUAL |
| GOLA_SIDE_RECESS | Frezim anësore për GOLA | LINE | ENDMILL_8 | W18 L400 | 18 | 0,0 | Y | face AUTO |
| GOLA_END_RELIEF | Relief fundor GOLA | RECT | ENDMILL_6 | 25×18 | 18 | 0,0 | — | face AUTO |
| DADO | Dado / kanal montimi | LINE | ENDMILL_8 | W18 L400 | 8 | 50,50 | Y | |
| RABBET | Rabat | LINE | ENDMILL_8 | W10 L400 | 8 | 0,0 | Y | face AUTO |
| SLOT | Slot / vijë frezimi | LINE | SLOT_4 | W4 L200 | 8 | 50,50 | X | |
| SAW_GROOVE | Kanal me disk | LINE | SAW_120 | W3.2 L400 | 8 | 50,50 | Y | |
| POCKET | Pocket [POCKET/KONTUR] | RECT | ENDMILL_6 | 60×40 | 6 | 100,100 | — | |
| CUTOUT | Cutout / hapje | RECT | COMPRESSION_6 | 100×60 | 18 | 100,100 | — | |
| MORTISE | Mortise | RECT | ENDMILL_8 | 40×12 | 25 | 50,50 | — | |
| CONTOUR | Kontur i jashtëm | CONTOUR | COMPRESSION_6 | W6 | 18 | 0,0 | — | outline in DXF |
| INNER_CONTOUR | Kontur i brendshëm | CONTOUR | ENDMILL_6 | W6 | 18 | 50,50 | — | |
| ARC_ROUTE | Frezim harku / radius | ARC | ENDMILL_6 | W6 R100 | 8 | 100,100 | 0°→90° | |
| ENGRAVE | Gdhendje [DEKOR] | LINE | VBIT_90 | W1 L150 | 1 | 50,50 | X | |
| V_GROOVE | V-Groove | LINE | VBIT_90 | W6 L300 | 3 | 50,50 | Y | |
| CHAMFER | Chamfer / fazetë [EDGE] | CONTOUR | CUSTOM | W3 | 3 | 0,0 | — | face AUTO |
| BEVEL | Bevel / pjerrësi | CONTOUR | CUSTOM | W6 | 3 | 0,0 | — | face AUTO |
| FRONT_TOOLPATH | Front CNC — profil / gravim [FRONT CNC] | PATH | ENDMILL_3 | W3 | 1.5 | — | — | `AUTO_PROFILE`, open |
| FRONT_POCKET | Front CNC — panel pocket | PATH | ENDMILL_6 | W6 | 5 | — | — | `POCKET_BOUNDARY`, closed |

All types default `side_mode:AUTO` unless noted, `recipe_status: CUSTOM | DEMO_UNVERIFIED | FRONT_MODEL`.
Every machine profile gets `ops` = all 39 legacy types + `MINIFIX_BOLT_PILOT FRONT_TOOLPATH FRONT_POCKET` (`cnc.rb:23`, `:3092`).

### 2.6 AUTO rules
**AUTO face** (`cnc_auto_face_for` `:243`), only for edge-type ops
(`HORIZONTAL_DRILL MINIFIX_DOWEL DOWEL CONFIRMAT GOLA_NOTCH GOLA_SIDE_RECESS GOLA_END_RELIEF RABBET CHAMFER BEVEL`; all others → `TOP`):
role contains left/majt → `RIGHT`; right/djatht → `LEFT`; bottom/fund/top/tavan/shelf/raft → `FRONT`; else `LEFT`.

**AUTO tool** (`cnc_auto_tool_for` `:263`), in order:
`HINGE_CUP→HINGE_35`, `COUNTERSINK→COUNTERSINK_90`, `COUNTERBORE→COUNTERBORE_15`, `SAW_GROOVE→SAW_120`, `CLAMEX→SLOT_4`,
`ENGRAVE/V_GROOVE→VBIT_90`, `CONTOUR/CUTOUT→COMPRESSION_6`;
PATH: strategy V_CARVE/ENGRAVE/VBIT→`VBIT_90`, BALL_NOSE/RELIEF_3D→`BALL_6`, else largest END_MILL/COMPRESSION/ROUGHER with Ø ≤ width (default 6) else `ENDMILL_3`;
DRILL: nearest Ø among `H_DRILL_*` (for HORIZONTAL_DRILL/MINIFIX_DOWEL) or `DRILL_*`;
LINE/RECT/ARC/CONTOUR: largest END_MILL/COMPRESSION/ROUGHER/SLOT_CUTTER with Ø ≤ width (default 6) else `ENDMILL_3`; fallback default tool / `CUSTOM`.

**AUTO position** (`cnc_auto_position_operation!` `:316`) — L,W,T of the row:
- `SHELF_LINE/SYSTEM32/DRILL_PATTERN`: pitch 32 (forced for SYSTEM32), start 64. Side panel (role side/ansor/majt/djatht):
  `axis X`, `x = clamp(x≤0?64:x, 5, L−5)`, `y = clamp(y≤0?37:y, 5, W−5)`, `usable = L − x − 64`; else `axis Y` mirrored.
  `count = clamp(floor(usable/pitch)+1, 1, 100)`.
- `HINGE_CUP/PLATE` (non-mechanism only): span=W; count = W<900:2, <1500:3, <2100:4, else 5; margin=min(100, 0.15W);
  `y=margin`, `pitch=max((W−2·margin)/(count−1),32)`; `x = 22.5` (cup) / `37` (plate), mirrored `L−x` when `hinge_side=right`.
- `MINIFIX_CAM`: `x=clamp(34,10,L−10)`, `y=clamp(50,15,W−15)`, count = W≥250?2:1, pitch = max(W−100,32).
- `MINIFIX_DOWEL/DOWEL/CONFIRMAT/HORIZONTAL_DRILL`: `axis X`, `x=clamp(50,15,max(L,W)−15)`, `y=T/2`, pitch=max((max(L,W)−100)/(n−1),32).
- `BACK_GROOVE` (v1.6.6 long side): gw=width, inset=`rear_offset_mm`(10), trim=`end_clearance_mm`(5).
  If L≥W: `axis X, x=trim, y = (LONG_EDGE_1 ? inset : W−inset)` clamped to [gw/2, W−gw/2], `length=L−2·trim`; else axis Y mirrored. Sets `auto_long_side:true`.
- `GOLA_SIDE_RECESS`: axis Y, x=y=0, length=max(W,10), depth≤T. `GOLA_END_RELIEF`: x=y=0, clamp size/depth.
- `GOLA_NOTCH`: see 2.9. Linear ops: clamp x∈[0,L], y∈[0,W], length ≤ axis span. Rect ops: clamp size to panel and x∈[0,L−w], y∈[0,W−h].

### 2.7 SMART SYSTEM 32 — both sides (`cnc.rb:1384–1512`)
- Side detection: text (role+name+code) contains `sideleft|side left|left side|ansore majt|majtas|side-l` → LEFT,
  right equivalents → RIGHT, `side|ansor` → SIDE. If <2 found: the two largest panels with T≤40, L>300, W>150 that match within 2 mm (L,W) and 0.5 mm (T).
- Request defaults (UI): `edge_offset_mm 37, pitch_mm 32, start_mm 64, end_mm 64, diameter_mm 5, depth_mm 12` (depth default `min(12, T−1)`).
- **Formula**: `N = floor((L − start − end)/pitch) + 1`; `x = start`, `axis X`; rail FRONT `y = edge`, rail REAR `y = W − edge`; face = interior face.
  Error if `L−start−end < 0`.
- 2 sides × 2 rails = 4 ops sharing `system32_pair_id = S32-<10 hex>`, `system32_rail FRONT|REAR`, `assembly_face INTERIOR`,
  `interior_face_method WORLD_CABINET_CENTER`, `source SMART_SYSTEM32_V159`, `recipe_status SMART_SYSTEM32`, `side_index`.
- Apply removes previous ops with `source=='SMART_SYSTEM32_V159'` on those parts, then appends valid ones.
- Validated example (`AJ_CNC_CABINET_3D_SYSTEM32_LIVE_SIM_VALIDATION_v1_5_9.json`): 720×560×18 → 19 holes/row, last x 640, 76 holes total.

### 2.8 Mechanism-linked hinges (`cnc.rb:1514–1740`)
- Front row: text contains front/door/der and not drawer/sirtar.
- **Side resolution priority**: front entity `opening_side` → cabinet definition `hardware_config_json['hinges'][code]`
  (fuzzy code match: normalized equal / suffix) → child entity with `role=='HardwareHinge'` and `target_part==code` (`hinge_side`, `hardware_preset`).
  Allowed sides `left|right|top|bottom`. If none → **warning, no op** (*"Bagllama nuk u hamendësua…"*).
- Count: assignment count, else `hardware_assignment_count_for_height(front vertical)` or ≤900:2, ≤1500:3, ≤2200:4, else 5.
- Front axis layout: compare row L/W with entity world bbox (horizontal from hinge axes, vertical = Z) to decide which local axis is vertical.
- **Cup** (`cnc_hinge_cup_spec` `:1620`): preset `cup_diameter_mm` (35), `cup_depth_mm` (12.5, capped `T−0.5`),
  `cup_edge_distance_mm` (5) ⇒ **centre = Ø/2 + edge = 22.5**; `top_offset_mm`/`bottom_offset_mm` (100).
  Left/right hinge: fixed coordinate = centre (left) or `H−centre` (right) on the horizontal axis; first = bottom offset,
  last = `V − top`, `pitch=(last−first)/(count−1)` along the vertical axis. Top/bottom hinge: transposed.
  Face TOP, `assembly_face DOOR_INNER`, `mechanism_linked:true`, `source MECHANISM_LINK_V160`, `auto_plan_key HINGE_CUP:<code>`.
- **Plate** (`:1675`) on the carcass side of that hinge side (LEFT/RIGHT side, or top/tavan, bottom/fund): Ø5, depth `min(12,T−0.5)`,
  along the side's long axis starting at the cup's first vertical coordinate (else 100), `front_offset = 37` from the front edge,
  same count/pitch, face = interior face, `assembly_face CABINET_INTERIOR`, `target_front_code`.
- Re-sync deletes stale hinge ops (mechanism_linked / key `HINGE_*` / source `AUTO_PLAN*`/`MECHANISM_LINK*`) cabinet-wide first; manual ones survive.

### 2.9 GOLA side notch (`cnc.rb:386–410`, outline `:1979`)
Outer-profile notch, not a pocket. `nd = notch_depth_mm` (25) clamped [1, L−1], `nh = notch_height_mm` (45) clamped [1, W−1];
depth = T, `through:true`, `tool_strategy OUTER_PROFILE_NOTCH`, tool chosen in GOLA card is MANUAL (not replaced by AUTO).
`x = RIGHT? L−nd : 0`, `y = TOP? W−nh : 0`. Stored `profile_points` (the two cut segments):

| Corner | profile_points | Stock outline polygon (DXF + UI) |
|---|---|---|
| TOP_LEFT | (0,W−nh)→(nd,W−nh)→(nd,W) | (0,0)(L,0)(L,W)(nd,W)(nd,W−nh)(0,W−nh) |
| TOP_RIGHT | (L,W−nh)→(L−nd,W−nh)→(L−nd,W) | (0,0)(L,0)(L,W−nh)(L−nd,W−nh)(L−nd,W)(0,W) |
| BOTTOM_LEFT | (0,nh)→(nd,nh)→(nd,0) | (0,nh)(nd,nh)(nd,0)(L,0)(L,W)(0,W) |
| BOTTOM_RIGHT | (L,nh)→(L−nd,nh)→(L−nd,0) | (0,0)(L−nd,0)(L−nd,nh)(L,nh)(L,W)(0,W) |

Validation: 560×720 notch 25×45 → area 402 075 mm² for all corners (`AJ_CNC_BIESSE_STYLE_GOLA_MINIFIX_3D_VALIDATION_v1_7_0.json`).
Process group = `EXTERNAL_CUTTING`. The notch RECT is **not** written as a rectangle in DXF (only the outline changes).

### 2.10 SMART MINIFIX 3/3 (`cnc.rb:3019–3792`)
One physical connector = 3 linked operations with the same `connection_id`:

| Role | Op type | Panel | Face | Position | Ø / depth (default recipe) |
|---|---|---|---|---|---|
| `CAM_HOUSING` | MINIFIX_CAM | host (top/bottom/shelf/traverse) | `cam_face` TOP/BOTTOM | `cnc_minifix_cam_xy`: LEFT (B,s) · RIGHT (L−B,s) · FRONT (s,B) · BACK (s,W−B) | Ø15 / 12.5 |
| `EDGE_BORE` | MINIFIX_DOWEL | host | edge LEFT/RIGHT/FRONT/BACK | `x=s`, `y=T/2`, axis Y for LEFT/RIGHT else X | Ø8 / 34 |
| `MATE_PILOT` | MINIFIX_BOLT_PILOT | mate (side) | TOP/BOTTOM from projection | world point of edge at (s, T/2) → mate u,v (clamped) | Ø5 / 11.5 |

- **Recipes** `CNC_CONNECTOR_RECIPES` (`:3025`): `SHOP_MINIFIX15_B34` (15/12.5, B34, edge 8/34, pilot 5/11.5),
  `HAFELE_MINIFIX15_M200_B34_5` (housing depth 14, `housing_depth_for_thickness_mm 19`), `HAFELE_MINIFIX15_M200_B24_5` (B24, edge 8/24),
  `HETTICH_RASTEX15_TWISTER_B34_5` (pilot 5/12), `HETTICH_RASTEX15_RAPID_B34_8` (pilot 8/30). Plus user recipes `USER_<TOKEN>` status `USER_PRESET_VERIFY_HARDWARE`.
- **AUTO cam face**: host top/tavan → BOTTOM; bottom/fund → TOP; shelf/raft → BOTTOM; else TOP.
- **AUTO edge** (`:3285`): for each edge, take host edge midpoint at mid-thickness in world, project into mate:
  `score = min(|t|, |t−T_mate|) + 5·(out-of-bounds distance)`; pick min if < 30 mm, else role fallback (left/right) else LEFT.
  Auto-plan contact threshold < 32 mm, max 2 mates per host (`:1789–1838`).
- **Positions** (`:3296`): span = W for LEFT/RIGHT, L for FRONT/BACK; n = clamp(count,1,12), m = clamp(margin(50),0,span/2);
  n=1 → span/2; else `s_i = m + i·(span−2m)/(n−1)`.
- **IDs**: `group_seed = pid|host_code|host_ep|target_code|target_ep|edge|recipe_id` (+`|MANUAL|<uuid>` for mouse/explicit);
  `connection_group_id = MFG-` + SHA1(seed)[0,12]; `connection_id = CN-` + SHA1(seed|idx)[0,12].
- **Metadata on each op**: `connection_id, connection_group_id, connection_role, recipe_id, recipe_status, hardware_code, recipe_source_note,
  part_entity_pid, mate_part_code, mate_entity_pid, b_mm, connection_edge, connection_s_mm, connector_index`;
  EDGE_BORE adds `horizontal_drill:true, drill_orientation:HORIZONTAL, required_station:HORIZONTAL_DRILLING, edge_face, edge_center_thickness_mm=T/2, edge_bore_to_cam_mm=B`.
- **Design-first validation** (`:3353`): machine-capability errors ("Makina … nuk e ka faqen …", "Profili … nuk deklaron …") are demoted to warnings
  prefixed `PLANIFIKIM CNC:` and set `machine_capability_pending, requires_other_setup, required_station`; geometry is re-checked in the real U/V/T basis
  (`cnc_minifix_geometry_errors` `:3325`: EDGE `s±r` within span, `z±r` within T; face holes within L×W, depth ≤ T+0.5).
- **Apply** (`:3750`): reject if any geometry error; per physical row remove old ops of same group with source `SMART_MINIFIX_V*`, append, write;
  then **read-back** `cnc_verify_minifix_persisted!` — every connection must have all 3 roles or the whole transaction aborts.
  Response includes `persisted_roles {cid:[roles]}` and `edge_bore_saved`; UI shows *"✓ EDGE BORE U RUAJT — SHPIM HORIZONTAL REAL"* / *"✓ 3/3 RUAJTUR"*.
- **Mouse placement** (`:3703`, `:3721`): click (x,y) in host 2D; edge = requested or min over edges of
  `clickDist(LEFT=x, RIGHT=L−x, FRONT=y, BACK=W−y) + contactPenalty` (penalty = 250 if unresolved, else 1.5·min(score,120));
  `s = y` for LEFT/RIGHT else `x`; count 1, unique `placement_uid` ⇒ each click is a new connection. Server clamps s to
  `[max(Ø/2+1, 5), span − that]` (`:3576`). UI snap FREE / 1 / 5 (default) / 32 mm (`cnc.html:370`); ghost shows dashed line edge→cam,
  cam circle, label `CLICK • MINIFIX • <EDGE> • B<b>` (`cnc.html:680`).
- **Linked MOVE** (`:3588`): dragging any role recomputes s (CAM: y or x; EDGE: x; PILOT: mate point → world → host uv), re-derives all 3, validates, writes per row identity.
- **Health 3/3** (`:3417`): groups by `connection_id`; reports missing/duplicate roles, orphans (no connection id), geometry status per item → `COMPLETE/INCOMPLETE`.
- Auto plan source `SMART_MINIFIX_AUTO_V173`; cleanup removes any `SMART_MINIFIX_AUTO_V*` before re-planning.

### 2.11 Front CNC toolpaths (`cnc.rb:3794–3968`)
Source: `CNC_FRONT_MODELS` (201 models, `cab.rb:9951`) — `{code,name,family,description,frames[[inset,rail,depth]…],splits[[h|v,ratio,rail,depth]…],motifs[[kind,…,depth]…],panel_pocket{shape,border_mm,depth_mm},motifs_on_panel}`;
families e.g. Klasik Industrial, Shaker, Hark, Katedrale, Diagonal, Lamela, Chevron…; motif kinds `diamond,x,flutes_v,flutes_h,soft_arch_top,cathedral_top,soft_arch_bottom,flutes_diag_pos,flutes_diag_neg,chevrons_up,chevrons_down,fan_top,fan_bottom` (paths from `cnc_motif_paths` `cab.rb:10737`).
Algorithm: fw/fh from metadata (fallback W/L); `scale = clamp(min/500, 0.24, 1.55)`, `profile_scale = clamp(scale,0.55,1.15)`, `safe = min(8, 0.08·min)`.
- Frame i: `inset = max(min(fr0·scale, 0.22·min), safe)`, `rail = max(min(fr1·scale, 0.10·min), 0.8)`, `depth = clamp(fr2·profile_scale, 0.45, 4)`;
  closed rectangle at `inset+rail/2` from each edge → `FRONT_TOOLPATH` `FRAME_i`.
- Splits (only when no panel pocket): `ratio∈[0.08,0.92]`, `inset = min(max(42·scale, safe), 0.18·min)`; h → line at y=fh·ratio, v → x=fw·ratio.
- Panel pocket: polygon from `cnc_front_mm_pocket_polygon` (border = min(max(border,18), 0.34·min); shapes rect / soft_arch_top / cathedral (sin^0.55) / soft_arch_bottom / soft_arch_both, 33 samples, rise = min(max(rise,20), 0.30·h)); depth clamp [0.8,9]; strategy `POCKET_BOUNDARY` → `FRONT_POCKET`.
- Motifs: depth = clamp(depth·profile_scale, 0.45, 4) (+pocket depth if `motifs_on_panel`, start_depth = pocket depth); engrave checkbox ⇒ `V_CARVE`.
- Points mapped to panel (swap x/y if front dims are transposed vs L/W), clamped to stock. Face: AUTO/FRONT→`TOP`, BACK→`BOTTOM`, else stored `face_mode`.
  `front_surface FRONT_FACE|BACK_FACE`, `feature_id FRONT-<code>-<SHA1(label+points)[0,10]>`, source `FRONT_MODEL_V172`.
- Apply replaces ops with source FRONT_MODEL_V164/V172 and read-back verifies feature ids before commit. Machine-capability errors become warnings.
Strategies: `AUTO_PROFILE`, `END_MILL`, `V_CARVE`, `BALL_NOSE`, `POCKET_BOUNDARY`.

### 2.12 AUTO PLAN cabinet (`cnc.rb:1742`, `:1841`)
Flags (UI checkboxes, all default true except force): `shelf`, `minifix`, `hinge`, `back_groove`, `gola`, `force_gola`.
Per row: side → 2× `SHELF_LINE` (keys `SHELF_FRONT`, `SHELF_REAR` with `x = max(L−37,37)`); side/top/bottom/shelf → `BACK_GROOVE`;
side and (name/role/cabinet contains "gola" or force) → `GOLA_NOTCH TOP_LEFT 25×45`. Then Minifix connections and mechanism hinges.
Apply: cleanup stale AUTO Minifix + hinge ops, upsert by `auto_plan_key`, Minifix read-back, single undo. Returns counts of operations/errors/warnings.

### 2.13 Industrial recipes v1.8 (`cnc.rb:4358`, `:4430`)
`MINIFIX_3X3_AUTO` (auto plan minifix only), `SYSTEM32_PAIR` (32/37/64/64/Ø5/12), `HINGE_MECHANISM` (sync hinges), `BACK_GROOVE_AUTO`,
`DRAWER_RUNNER_32`→DRAWER_RUNNER, `HANDLE_DRILL`, `LED_SLOT`, `DADO`, `POCKET`, `CUTOUT` (single AUTO op on selected part, source `AJ_INDUSTRIAL_RECIPE_V180`),
`FRONT_LIBRARY` (returns `action: OPEN_FRONT_EDITOR`). Feature families: CONNECTOR, SYSTEM32, HINGE, HARDWARE, FRONT, GROOVE, CONTOUR, POCKET, DRILLING, MACHINING.
Benchmarked systems list (`CNC_INDUSTRIAL_BENCHMARK_SYSTEMS`): woodWOP, bSolid, Maestro, Cabinet Vision, imos iX, SWOOD, ALPHACAM, Vectric, TopSolid, NC-HOPS.

### 2.14 Tool library (`CNC_TOOL_LIBRARY`, `cnc.rb:33`) — 42 tools `{id,name,kind,diameter_mm,orientation}`
| Kind | IDs (Ø mm) |
|---|---|
| DRILL (AXIAL) | DRILL_3, _4, _5, _6, _8, _10, _12, _15, _20, _26, _35 |
| DRILL (HORIZONTAL) | H_DRILL_5, H_DRILL_8 |
| HINGE_BIT | HINGE_35 ("Burgji / Forstner bagllame Ø35") |
| COUNTERSINK / COUNTERBORE | COUNTERSINK_90 (12), COUNTERBORE_15 |
| END_MILL | ENDMILL_3, 4, 5, 6, 8, 10, 12 |
| COMPRESSION | COMPRESSION_6, 8, 10, 12 |
| ROUGHER | ROUGHER_6, 8, 12 |
| BALL_NOSE | BALL_6, BALL_8 |
| V_BIT (Ø0) | VBIT_60, VBIT_90 |
| SLOT_CUTTER | SLOT_3, 4, 6, 8 |
| SAW | SAW_120, SAW_150 |
| AGGREGATE / CUSTOM (Ø0) | AGGREGATE, CUSTOM ("Vegël custom / ID real i makinës") |

`tool_id` = AJ library id; `machine_tool_id` = the real controller tool number/name (free text; AUTO copies tool_id).

### 2.15 Machine head: fixed drill bank + ATC (`cnc.rb:115–222`)
Default setup per machine (`cnc_default_head_setup`):
- BIESSE maker: banks `V_X` VX1–VX5 and `V_Y` VY1–VY5 at offsets −64,−32,0,32,64 (DRILL_5, role SYSTEM32), `VC15` (V_SINGLE, DRILL_15, MINIFIX_CAM),
  `HX8` (H_X, H_DRILL_8, MINIFIX_EDGE), `HY8` (H_Y). Other P2P (regex `P2P|DRILL|SIX|ROVER|MORBIDELLI|CENTATEQ|DRILLTEQ|WEEKE|BREMA|SKIPPER`): only VX/VY 5+5. Routers: none.
- ATC: `T01 HINGE_35 (HINGE_CUP)`, `T02 ENDMILL_4 (BACK_GROOVE)`, `T03 ENDMILL_6`, `T04 ENDMILL_8 (ROUTING)`, `T05 COMPRESSION_6 (CONTOUR)`.
- `rules`: `prefer_fixed_drill_head:true, hinge_cup_source:ATC, routing_source:ATC, back_groove_source:ATC, fallback_drill_source:ATC`; `pitch_mm 32`.
- Status `STARTER_VERIFY_MACHINE` / `ATC_ONLY_STARTER`; saving sets `USER_CONFIGURED_UNVERIFIED`. Sanitizer: ≤80 fixed slots, banks `V_X V_Y V_SINGLE H_X H_Y H_SINGLE`, Ø 0.1–200; ≤120 ATC slots `T01…`, Ø 0–500.
Boring-head presets (sim only, `CNC_BORING_HEAD_PRESETS` `:47`): `SINGLE`, `BIESSE_BH10` (5X+5Y, 32), `BIESSE_BH17L` (+ horizontal 4X/2Y), `GENERIC_5X32` (+2/2).
Simulator capability (`:70`): Biesse → `P2P_BORING_HEAD_ATC` (default BH10, edge HORIZONTAL_HEAD); P2P/drill/six-sided → `P2P_GENERIC`; else `ROUTER_ATC` (all ATC).

### 2.16 Machine profiles and CAM catalog
`CNC_MACHINE_PROFILES` (`cnc.rb:22`) — 96 records `{id,maker,family,controller,type,verification,bridge,formats[],default_format,native_formats[],faces[],ops[]}`
(+`AJ_CAM_PACKAGE` appended to all formats, `:4372`; `simulator` capability added for UI).
- `verification`: `draft` (universal_p2p, universal_nesting, custom_cnc), `configurable` (linuxcnc, mach3_4, grbl, massocnc), `bridge` (all branded). No profile is `machine_tested`.
- `faces`: 6 (`TOP BOTTOM LEFT RIGHT FRONT BACK`) for P2P/six-sided; 2 (`TOP BOTTOM`) for nesting/router.
- Representative rows: `biesse` (CIX/BPP native, default DXF), `homag_weeke` (MPR/MPRXE), `scm_morbidelli` (SCM_NATIVE/PGM), `holzher` (HOP),
  `shopbot` (SBP default), `heidenhain` (H), `siemens` (MPF/SPF), `linuxcnc` (NGC), `mach3_4` (TAP), `grbl` (GCODE), `hundegger`/`weinmann` (BTL),
  `tpa_generic`/`alberti`/`felder_*` (TPA), `custom_cnc` (CUSTOM_TEMPLATE). Biesse-style family: biesse, biesse_rover, biesse_brema, biesse_skipper, biesse_intermac.
- `CNC_CAM_PROGRAMS` (16, `:27`): truncad, bsolid, woodwop, maestro_cnc, maestro_lab, campus, nchops, alphacam, cabinet_vision, swood_cam, woodlab_cam,
  vectric_aspire, vectric_vcarve_pro, vectric_vcarve_desktop, vectric_cut2d_pro, vectric_cut2d_desktop — `{id,name,vendor,category,safe_bridge:'DXF',imports,outputs,native_candidates,machines,status,note}`;
  status `POSTPROCESSOR_REQUIRED | SAMPLE_REQUIRED | DXF_BRIDGE_VERIFIED`. `CNC_CAM_BRIDGES` = names + "Custom CAM / Controller".
- "TrunCAD-style" in this code = UX inspiration (mouse placement, design→production) + **reference-folder import** of the user's own TrunCAD/CAM outputs into the Learning Lab; there is no TrunCAD format writer.

### 2.17 Post-processor outputs
Format resolution (`cnc_machine_format` `:225`): requested → profile default → first format. Native gate (`cnc_native_format_blocked?` `:233`):
native ⇒ blocked unless lab manifest `generator_ready==true && validation_status=='MACHINE_TESTED'` (never true in practice). Export raises
*"Formati … kërkon postprocesor/sample real të verifikuar…"*; test package silently falls back to DXF.

Extension map (`:2189`): AJIR→`ajcnc.json`, DXF, CSV, ISO_GCODE/NC→`nc`, TAP, GCODE, NGC, MPF, SPF, H, SBP, MPR, MPRX, MPRXE, CIX, BPP, HOP, PGM, PGMX, TPA, ARD.
Writers exist only for AJIR, DXF, CSV and ISO family (`ISO_GCODE NC TAP GCODE NGC MPF SPF` all use the same generic writer); anything else → *"Nuk ka adapter të verifikuar…"*.

**DXF (R12-style ASCII, mm, `cnc_write_dxf` `:2012`)** — code/value pairs separated by `\n`; empty HEADER; ENTITIES only; Z=0.
- `PANEL_OUTLINE` LINEs from the physical outline (rectangle or GOLA polygon).
- Only TOP/BOTTOM ops. DRILL → `CIRCLE` per hole, layer `<TYPE>_D<dia>_Z<depth>_<FACE>`, radius Ø/2. LINE → one LINE (centreline), layer `<TYPE>_W<w>_Z<d>_<FACE>`.
  RECT → 4 LINEs, layer `<TYPE>_Z<d>_<FACE>` (GOLA profile skipped). PATH → LINE segments (+closing), layer `<TYPE>_<STRATEGY>_W<w>_Z<d>_<FACE>`.
  ARC → `ARC` (10/20 centre, 40 r, 50/51 angles). CONTOUR (type CONTOUR only) → panel rectangle on `CONTOUR_Z<d>_<FACE>`.
- Layer names sanitized: upper-case, `[^A-Z0-9_\-.]→_`, max 80 chars (e.g. `SYSTEM32_D5.0_Z12.0_TOP`).
```
0
SECTION
2
HEADER
0
ENDSEC
0
SECTION
2
ENTITIES
0
LINE
8
PANEL_OUTLINE
10
0.0
20
0.0
30
0
11
720.0
21
0.0
31
0
...
0
CIRCLE
8
SYSTEM32_D5.0_Z12.0_TOP
10
64.0
20
37.0
30
0
40
2.5
0
ENDSEC
0
EOF
```
**Face DXFs** (`:2070`): `<stem>_FACE_<FACE>.dxf` for each face with ops; outline `PANEL_<FACE>_OUTLINE` (L×W, W×T, or L×T); layer `<TYPE>_<FACE>_Z<depth>`; edge holes drawn at (x along edge, y in thickness).

**Operation CSV** (`:2130`), header:
`PART_ID,PART_CODE,BARCODE,OPERATION_ID,FEATURE_ID,CONNECTION_ID,CONNECTION_GROUP,CONNECTION_ROLE,RECIPE_ID,HARDWARE_CODE,TYPE,FACE,X_MM,Y_MM,DEPTH_MM,START_DEPTH_MM,DIAMETER_MM,WIDTH_MM,HEIGHT_MM,LENGTH_MM,COUNT,PITCH_MM,AXIS,TOOL_ID,MACHINE_TOOL_ID,TOOL_STRATEGY,FRONT_MODEL_CODE,FRONT_FEATURE,CLOSED,PATH_POINTS` (PATH_POINTS = point count).

**Generic ISO preview** (`cnc_write_iso_gcode` `:2140`): metric absolute XY plane, safe Z 20, no tool change/spindle/feed words,
TOP face only; DRILL → plunge per hole; LINE → plunge + single G1; PATH (non-pocket) → polyline (+close). Anything else (RECT pockets, BOTTOM/edge faces,
contours, arcs) is "unsupported": in the job export this **raises**; in the test package it is skipped. Sample (test piece):
```
(AJ CNC GENERIC ISO PREVIEW - VERIFY POSTPROCESSOR BEFORE MACHINE USE)
(PART TEST-300X200X18 300.0x200.0x18.0 mm)
G21 G90 G17
G0 Z20.000
(TEST-DRILL_PATTERN DRILL_PATTERN TOOL DRILL_5 MACHINE_TOOL DRILL_5)
G0 X30.000 Y30.000
G1 Z-5.000
G0 Z20.000
...
(TEST-GROOVE GROOVE TOOL ENDMILL_4 MACHINE_TOOL ENDMILL_4)
G0 X80.000 Y25.000
G1 Z-3.000
G1 X80.000 Y165.000
G0 Z20.000
M30
```

**Job package** (`cnc_export_package` `:2193`, v1.8 wrapper `:4567`). Order: industrial audit (block on error) → preflight (block on error) →
production filtering → `UI.select_directory` → folder `AJ_CNC_<PROJECT≤28>_<YYYYMMDD_HHMMSS>/`:
| File | Content |
|---|---|
| `<barcode>.ajcnc.json` | `{schema, machine, cam_bridge, output_format, part (row payload incl. all ops), production_operations, production_profile}` |
| `<barcode>.dxf`, `<barcode>_FACE_<FACE>.dxf` | from production ops (filtered + ordered + manual tool overrides) |
| `<barcode>.csv` / `.nc` / `.tap` … | only when that format is chosen |
| `BARCODE_CNC_MAP.csv` | `BARCODE,PART_ID,POSITION,CABINET,PART_CODE,PART_NAME,COPY,AJ_CNC_IR_FILE,DXF_FILE,GENERATED_FILE,MACHINE_PROFILE,CAM_BRIDGE,OUTPUT_FORMAT` (one row per physical copy) |
| `FACE_DXF_MAP.csv` | `BARCODE,PART_ID,PART_CODE,FACE,OPERATIONS,DXF_FILE` |
| `AJ_CNC_MACHINE_PROCESS_PROFILE.json`, `AJ_CNC_PREFLIGHT.csv`, `AJ_CNC_PROCESS_QUEUE.csv`, `AJ_CNC_LAYER_AUDIT.csv`, `AJ_CNC_PART_ATTRIBUTES.csv` | production control (2.20) |
| `SETUP_SHEET.html` | operator sheet — **helper `cnc_setup_sheet_html` is not defined anywhere in the archive** (see §5) |
| `AJ_CNC_FEATURE_SUMMARY.json`, `AJ_CNC_FEATURES.csv`, `README_MACHINE_TRANSFER.txt` | v1.8 feature engine |
| `AJ_CNC_JOB_MANIFEST.json`, `MANIFEST_SHA256.txt` (`<sha256>  AJ_CNC_JOB_MANIFEST.json`) | manifest incl. outputs list; SHA re-computed after v1.8 rewrite |
`AJ_CAM_PACKAGE` = same package generated with CSV as primary output and manifest `output_format: AJ_CAM_PACKAGE`.

**Test package** (`:1925`): `AJ_CNC_TEST_<ts>/` with `README_TEST_ONLY.txt`, `AJ_TEST_PANEL.ajcnc.json`, `.dxf`, face DXFs, `.csv`, optional ISO;
panel `TEST-300X200X18` with DRILL_PATTERN (30,30, 4×32 X, Ø5 Z5), GROOVE (80,25, L140 Y, W4 Z3), POCKET (210,120, 35×25 Z2).

### 2.18 Postprocessor Learning Lab (`cnc.rb:2311–2664`)
- Sample roles: `VERTICAL_DRILL, HORIZONTAL_DRILL, HINGE, GROOVE, POCKET, CONTOUR, TOOL_CHANGE, SECOND_SETUP, EMPTY_PART, POSTPROCESSOR_FILE`.
- Import: `UI.openpanel`, ≤100 MB, byte copy to `samples/<ts>_<sha10>_<safe name>`, SHA256; optional known values (X, Y, depth, Ø/width, tool, thickness) searched as
  raw, `%.1f`, `%.2f`, `%.3f`, int variants → first 20 line numbers per key.
- Analysis: binary if contains NUL; text guess by extension (`.mpr*`→WOODWOP/MPR, `.cix`, `.bpp`, `.hop`, `.pgm*`→SCM/MAESTRO, `.tpa`, ISO family, XML, CSV/TSV); markers
  found among `X Y Z U V W DIA DIAMETER DEPTH TOOL T= F= S= G0 G1 G2 G3 M03 M05 M06 MPR CIX BPP HOP PGM PGMX`; line count; CRLF/LF.
- Reference-folder import (TrunCAD/CAM): recursive, allowed ext `.mpr .mprx .mprxe .cix .bpp .hop .pgm .pgmx .tpa .nc .cnc .tap .gcode .ngc .mpf .spf .xml .csv .tsv .txt .ini .cfg .conf .json .dxf .pp .post`,
  ≤500 files, role from filename regex (edge/horizontal/quer/seitenbohr → HORIZONTAL_DRILL; hinge/band/topf/cup/bagll/mentesh → HINGE; groove/slot/nute/kanal/falz; pocket/tasche/xhep;
  contour/profile/outline/cutout/kontur; tool change/atc/wechsel/magazin; setup2/flip/bottom/seite2; empty/blank/header/footer/leer; drill/bore/hole/bohr/vrim; else POSTPROCESSOR_FILE);
  `reference_pack_id TRUNCAD-<ts>-<6hex>`.
- Re-learn: group by (role, extension); with ≥2 text samples compare line-by-line → `static_lines` / `variable_lines`.
  Required roles = VERTICAL_DRILL, HINGE, GROOVE, TOOL_CHANGE (+HORIZONTAL_DRILL if edge faces, +CONTOUR if nest/router/3-/5-axis).
- Status ladder: `DRAFT → SAMPLE_PARSED → STRUCTURE_VERIFIED` (auto) → `CAM_VERIFIED → MACHINE_TESTED` (operator, requires full coverage). `generator_ready` always reset to false.

### 2.19 Simulation (UI, `cnc.html:577–760`)
- Views: `CABINET` (canvas, world polygons, orbit drag 0.009 rad/px, pitch ±1.45, shift/middle = pan, wheel zoom ×exp(−dy·0.0011) in [0.18,8], click = pick,
  dbl-click = fit, presets ISO(yaw −0.78, pitch 0.48)/FRONT/TOP/RIGHT, EXPLODE), `2D` (SVG 900×650, panel fitted to 720×470), `3D` (extruded panel polygon incl. GOLA notch,
  orbit/zoom [0.35,4]/dbl-click reset yaw −0.72 pitch 0.48).
- **Plan** (`buildSimPlan` `:591`): per op choose source: HINGE_CUP→ATC; DRILL with matching fixed slots → `BORING_HEAD` (face) or `HORIZONTAL_HEAD` (edge); else `ATC`.
  Fixed slot match: bank `V_<axis>` (or V_SINGLE) for face, `H_X` for LEFT/RIGHT, `H_Y` for FRONT/BACK (or H_SINGLE), |Ø−slotØ| ≤ 0.26.
  Gang (SYSTEM32/SHELF_LINE/DRILL_PATTERN): longest run of same-bank slots whose offset steps equal the op pitch (±0.35) ⇒ g holes per cycle (12 holes on BH10 ⇒ 5+5+2,
  badge *"5 VRIMA NJËKOHËSISHT"*). ATC slot: same tool_id, else |Ø| ≤ 0.26. OPTIMIZE TOOL sorts cycles by source priority (BORING_HEAD, HORIZONTAL_HEAD, ATC), then tool, face, original order.
- **State machine** (timer 33 ms, `inc = 0.045·speed`, speed 0.5/1/2/4): `TOOL_RETURN(×0.72) → TOOL_PICK(×0.60)` for ATC tool change,
  `HEAD_SELECT(×0.90)` for fixed heads, then `MOVE(×1.45) → CUT(×1.0, drives material-removal phase) → RETRACT(×1.65)` → next cycle;
  end `FINISH_RETURN(×0.72)` if an ATC tool is loaded, `HOME(×1.2)`, `DONE`. Same tool+source ⇒ no pick/return between cycles.
  Stage labels (sq): *ATC • KTHE VEGLËN NË MAGAZINË*, *ATC • MERR VEGLËN NGA SLOTI*, *KOKA FIKSE • AKTIVIZO SPINDLAT (PA ATC)*, *POZICIONIMI I KOKËS*, *PËRPUNIM LIVE*, *TËRHEQJA E KOKËS*, *KOKA NË HOME*.
- Controls: PLAY LIVE (resumes after PAUSE), PAUSE, STOP (reset to READY), STEP ◀/▶ (per cycle or per hole), timeline slider, speed; floating dock in 3D.
  HUD: process label + face, hole n/total or gang cycle, phase %, unit badge, tool/machine tool, head/slot, depth, spindles.
- 3D rig (`machineRig3D` `:709`): gantry, spindle, active tool, ATC magazine slots with requested tool highlighted, fixed drill bank; edge bores drawn as horizontal tunnel EDGE→CAM growing during CUT; PATH ops drawn progressively with head following.
- Colours: active `#f06d78`, GOLA `#55d3e5`, MINIFIX `#b792ff`, HINGE `#7bd88f`, DRILL `#69a9ff`, LINE `#d8ad52`.

### 2.20 Production Control / process planner (`cnc.rb:3971–4334`)
- **11 process groups** (default order 10…110): `EXTERNAL_CUTTING, INTERNAL_CUTTING, SLOT_MILLING_TOP, SLOT_MILLING_BOTTOM, POCKET_MILLING_TOP, POCKET_MILLING_BOTTOM, FACE_DRILLING_TOP, FACE_DRILLING_BOTTOM, SIDE_DRILLING, FRONT_DECOR, OTHER`.
- Group mapping (`cnc_process_group_id` `:3996`): GOLA profile → EXTERNAL_CUTTING; DRILL on edge → SIDE_DRILLING; DRILL → FACE_DRILLING_TOP/BOTTOM; FRONT_*/ENGRAVE/V_GROOVE/CHAMFER/BEVEL/front model → FRONT_DECOR;
  LINE family → SLOT_MILLING_*; RECT/pocket strategy → POCKET_MILLING_*; CONTOUR → EXTERNAL; INNER_CONTOUR/CUTOUT/ARC_ROUTE/PATH → INTERNAL; else OTHER.
- Per-group params: `enabled, order(1–999), tool_mode AUTO|MANUAL, tool_id, machine_tool_id, radius_comp (AUTO_OUTSIDE ext / AUTO_INSIDE int / CENTER; LEFT, RIGHT, MACHINE_DEFAULT), entry_mode/exit_mode (MACHINE_DEFAULT VERTICAL TANGENTIAL SIDE), feed_mode (TOOL_RECIPE MANUAL MACHINE_DEFAULT), feed_mm_min, plunge_mm_min, rpm, allowance_mm, z_offset_mm, direction AUTO|CW|CCW, step_percent 1–100, slot_as_pocket, blind_cycle, through_cycle, drill_speed, drill_to_pocket_threshold_mm, notes`.
- Profile: `coordinate {system X+Y+|X+Y-|X-Y+|X-Y-, origin LOWER_LEFT|LOWER_RIGHT|UPPER_LEFT|UPPER_RIGHT, rotation 0/90/180/270, mirror_x, mirror_y, apply_to_safe_exports}`,
  `optimizer {group_by_process, group_by_tool, preserve_connector_pairs, minimize_tool_changes}`, `layer_compatibility`. Status DRAFT_UNVERIFIED → USER_CONFIGURED_UNVERIFIED on save.
- **Machine XY** for the queue (`:4137`): origin flip (LR: x=L−x; UL: y=W−y; UR: both) → mirrors → rotation (90: (W−y, x); 180: (L−x, W−y); 270: (y, L−x)) → sign by system. Not applied to DXF/CSV.
- **Effective ops**: disabled groups excluded (not deleted), sorted by group order then original index, MANUAL tool override per group.
- **Machine unit** (`:4157`): non-drill → ATC_ROUTER; HINGE_CUP with ATC rule → ATC_HINGE; matching fixed slot (±0.26) → FIXED_DRILL_HEAD / FIXED_HORIZONTAL_HEAD; else ATC_DRILL / ATC_OR_HORIZONTAL_AGGREGATE.
- Queue columns: `SEQUENCE ENABLED GROUP GROUP_ORDER POSITION CABINET PART_ID BARCODE PART_CODE OPERATION_ID TYPE FACE SOURCE_X SOURCE_Y MACHINE_X MACHINE_Y DEPTH MACHINE_UNIT TOOL_ID MACHINE_TOOL_ID TOOL_MODE RADIUS_COMP ENTRY EXIT DIRECTION FEED_MODE FEED PLUNGE RPM`; sort enabled first, group order, position, code, op index.
- **Layer parser** (`:4198`): tokens `Z<depth>`, `D<dia>`, `C<center>`; `DSIDE|SIDE_DRILL`→SIDE_DRILLING; `ABF-…D`→FACE_DRILLING; GROOVE/SLOT→SLOT_MILLING; POCKET→POCKET_MILLING; PROFILE_ON/CONTOUR→PROFILE_ON; `AJCNC…DRILL|D`→FACE_DRILLING.
  Source AJCNC or ABF_COMPAT (prefix ABF / POCKET_). Examples: `AJCNC-DRILL-Z11-D8`, `AJCNC-DSIDE-Z8-D5-C9`, `AJCNC-GROOVE-Z7`, `AJCNC-POCKET-Z5`, `AJCNC-PROFILE_ON-Z18`, `ABF-Z11-D8`, `ABF_GROOVE-Z7`, `POCKET_PROFILE-Z5`, `ABF_Profile_On-Z18`. Audit only — no geometry is created from layer names.
- **Preflight** (`:4251`): per part errors = invalid dims, missing Part ID, missing barcode, op validation errors (enabled only); warnings = missing material, no ops, all disabled, op warnings; unrecognized AJCNC/ABF layers add warnings. Any error blocks export.
- Preflight CSV: `STATUS POSITION CABINET PART_ID BARCODE PART_CODE PART_NAME MATERIAL DECOR QTY LENGTH WIDTH THICKNESS OPS ENABLED_OPS EXCLUDED_OPS ERRORS WARNINGS`; layer CSV `LAYER COUNT RECOGNIZED SOURCE PROCESS DEPTH_MM DIAMETER_MM CENTER_MM`; part attributes CSV `POSITION CABINET PART_ID BARCODE PART_CODE PART_NAME MATERIAL DECOR QTY LENGTH WIDTH THICKNESS`.

### 2.21 Validation rules (`cnc_validate_operation` `:1190`)
Errors: dims ≤0; face not in machine `faces`; type not in machine `ops`; depth ≤0; TOP/BOTTOM depth > T+0.5 unless `through`;
DRILL Ø≤0, any hole circle outside L×W (face) or outside edge span / thickness (edge); LINE width/length ≤0 or out of panel (TOP/BOTTOM, by axis);
RECT size ≤0 or outside; ARC radius ≤0; PATH <2 points or point outside (TOP/BOTTOM); no tool; LINE/PATH tool Ø > channel width (except SAW).
Warnings: tool not in library; tool CUSTOM; machine not `machine_tested|configurable`; recipe `DEMO*`; PATH pocket strategy needs verified CAM; CONTOUR needs comp/lead-in check.
Tolerance 0.01 mm on bounds. Apply refuses on any error. Minifix/front relax machine-capability errors (2.10, 2.11).
**Industrial audit** (`:4463`, blocks export): Minifix op without connection id, connection missing a role ⇒ error; System32 pair missing FRONT/REAR ⇒ warning;
hinge cup count ≠ plate count ⇒ warning; face not in machine profile ⇒ warning. Status ERROR/WARN/READY.

---

## 3. UI features of the CNC workspace (`cnc.html`)

**Header buttons** (`:115`): ↻ REFRESH, ◎ PANEL NGA SKETCHUP, ⚙ MAKINA, ▶ SIMULO, EKSPORTO (part), ⚙ AVANCUAR / ← THJESHTË,
CNC MACHINE HUB, PRODUCTION CONTROL, POSTPROCESSOR LAB, TEST CNC, PAKETA E PROJEKTIT (all parts). Body class `simpleMode` / `advancedMode`.

**Left column**: barcode scan field (Enter = scan) + active part; counters KORPUSE / PJESË / OPERACIONE / BARKODE; part list grouped
*KORPUS → PJESË* with search, prev/next, badges (`HINGE ←/→` when mechanism linked, has-CNC); AUTO PLAN card (checkboxes Vrima raftesh, Minifix,
Bagllama, Kanal shpina, GOLA kur njihet, GOLA detyrimisht; PREVIEW AUTO / APLIKO AUTO; PREVIEW / SYNC MENTESHAT); SMART SYSTEM 32 card
(offset 37, pitch 32, start 64, end 64, Ø5, depth 12; PREVIEW / APLIKO 2 ANËT).

**Centre**: step strip 1–5, tabs KORPUS 3D / PANEL 2D / SIMULIM 3D / KINEMATIKË CNC (notice) / POSTPROCESSOR LAB; view toolbar
(KORPUS, 2D, 3D SIM, ✥ MOVE CNC; ISO/FRONT/TOP/RIGHT/FIT/EXPLODE); legend (Panel, Selektuar, Ka CNC, Aktiv në sim); cabinet canvas;
simulator SVG with HUD *LIVE CNC + ATC SIMULATOR*, ATC strip (UNIT state, Tool/Spindle), floating dock (PLAY LIVE, PAUSE, STOP, ⚙ KOKA / BURGIAT / ATC,
drill-head preset select AUTO/SINGLE/BH10/BH17L/GENERIC, OPTIMIZE TOOL, speed), timeline with STEP/PLAY/PAUSE/STOP.

**Right workspace column (simple mode)** — "2. PUNIMET": MINIFIX, VRIMA RAFTESH 32, MENTESHA, KANAL SHPINE, GOLA, FRONT CNC, POCKET, CUTOUT,
⚡ AUTO KORPUS, + TË GJITHA OPERACIONET / ADVANCED. `quick(type)` selects type and sets side/position/tool to AUTO. Industrial recipe buttons
(MINIFIX 3/3 AUTO, SYSTEM32 PAIR, MENTESHA MEKANIZËM, BACK GROOVE AUTO, RUNNER 32, HANDLE DRILL, LED SLOT, DADO, FRONT LIBRARY CAM, audit).
"3. MAKINA / OUTPUT": machine select, format select, CAM select, status lines.
Context cards: **SMART MINIFIX** (mate panel select carrying `data-code`/`data-entity-pid`, recipe, contact edge AUTO/LEFT/RIGHT/FRONT/BACK, cam face, count, margin,
SNAP, B, cam/edge/pilot Ø+depth; PREVIEW AUTO, APLIKO AUTO, ✚ VENDOS 1 ME MAUS, ∞ VENDOS DISA, preset name + RUAJ PRESET, ANULO MAUS, MOVE CNC, ✓ KONTROLLO 3/3);
**GOLA** (corner LART-MAJTAS/…, notch depth, height, cutter; live 3D preview `golaPreview`, APPLY sends `cnc_apply` with `tool_mode MANUAL`);
**FRONT CNC** (model select, face AUTO/FRONT/BACK, strategy AUTO_PROFILE/V_CARVE/BALL_NOSE/END_MILL, engrave checkbox; PREVIEW TOOLPATH / GJENERO NË CNC);
**TË GJITHA OPERACIONET** grid grouped by category; **Parametrat** form (`f_<field>` inputs; APLIKO NË PJESË, RESET); op list (edit, delete, VALIDATE, PASTRO); AUTO/MANUAL explainer.
Simple mode hides technical Minifix params (B, Ø, depths) and labs; AVANCUAR shows them.

**Far right**: Part Identity (Part ID, barcode base, cabinet/position, material, mechanism link text), Validation panel, industrial flow.

**Modals**: PRODUCTION CONTROL (tabs DATA CONTROL with status filter + SELECT, MACHINE PROCESS with coordinates/optimizer/groups table + advanced fields,
PROCESS QUEUE, LAYER / PROCESS MAP; RUAJ PROFILIN E MAKINËS, ↻ PRE-FLIGHT) and HEAD SETUP (fixed bank table ON/Spindle/Bank/offset/Tool/Ø/Role,
+VERTICAL X/Y, +HORIZONTAL X/Y, PASTRO KOKËN; ATC table ON/Slot/Tool/Ø/Kind/Role, +SLOT ATC, PASTRO ATC; RUAJ PËR KËTË MAKINË).

**Live editing**:
- *MOVE CNC* (`toggleCadMove`, `initOpDrag` `:556–560`): 2D only; mousedown on an op marker (`data-op-index`) within 30 px of its anchor starts drag;
  anchor for edge ops sits on the panel border (LEFT x0, RIGHT x0+pw, FRONT bottom, BACK top); drop → `cnc_move_operation` with new x/y (edge ops keep y = T/2).
- *Minifix mouse*: requires active part + mate; mousemove updates snapped ghost; click → `cnc_place_minifix_mouse` with `{pid,code,entity_pid,target_code,target_entity_pid,recipe_id,edge,cam_face,b_mm,…,x_mm,y_mm (0.1 rounded),count:1,manual_instance:true}`.
  Returned host+mate parts are merged immediately (`mergeReturnedParts`), full refresh after 700 ms; single mode exits after one placement, multi stays active.
- 2D overlays: `MINIFIX FACE ↔ EDGE` links, EDGE DETAIL cross-section (thickness, Ø, depth, T/2), GOLA cut path, handles.
- Active part is preserved across refresh by `pid+code+entity_pid`.

---

## 4. Data schemas (examples)

### 4.1 Operation (AJ-CNC-IR element in `operations_json`)
```json
{
  "type": "MINIFIX_DOWEL", "kind": "DRILL", "category": "LIDHJE", "label": "Minifix — shpim horizontal EDGE",
  "operation_id": "OP-3F9A1C22B7D0", "feature_id": "FT-91AB22C0FE",
  "part_id": "AJP-1A2B3C4D5E6F7081", "barcode": "AJC-0F1E2D3C4B5A", "revision": 4,
  "face": "LEFT", "side_mode": "MANUAL", "position_mode": "MANUAL",
  "x_mm": 50.0, "y_mm": 9.0, "diameter_mm": 8.0, "depth_mm": 34.0, "count": 1, "pitch_mm": 0.0, "axis": "Y",
  "tool_mode": "AUTO", "tool_id": "H_DRILL_8", "machine_tool_id": "H_DRILL_8",
  "tool": {"id":"H_DRILL_8","name":"Burgji horizontal Ø8","kind":"DRILL","diameter_mm":8,"orientation":"HORIZONTAL"},
  "machine_id": "biesse", "cam_bridge": "bSolid", "recipe_status": "SHOP_STANDARD_VERIFY_HARDWARE_CODE",
  "connection_id": "CN-5D2E8F10A3B4", "connection_group_id": "MFG-77C1E0A9D2F3", "connection_role": "EDGE_BORE",
  "recipe_id": "SHOP_MINIFIX15_B34", "hardware_code": "SHOP_MINIFIX15_B34",
  "connection_edge": "LEFT", "connection_s_mm": 50.0, "b_mm": 34.0, "connector_index": 1,
  "part_entity_pid": 120345, "mate_part_code": "SIDE-L", "mate_entity_pid": 120310,
  "horizontal_drill": true, "drill_orientation": "HORIZONTAL", "required_station": "HORIZONTAL_DRILLING",
  "edge_face": "LEFT", "edge_center_thickness_mm": 9.0, "edge_bore_to_cam_mm": 34.0,
  "feature_family": "CONNECTOR", "feature_recipe_id": "MINIFIX_3X3_AUTO", "manufacturing_class": "CONNECTOR",
  "setup_group": "EDGE_LEFT", "feature_engine": "AJ_INDUSTRIAL_FEATURE_ENGINE/1.0",
  "source": "SMART_MINIFIX_V173", "created_at": "2026-09-15T10:40:10+02:00", "updated_at": "2026-09-15T10:40:10+02:00"
}
```
Optional per-type keys: `through`, `width_mm`, `height_mm`, `length_mm`, `radius_mm`, `start_angle_deg`, `end_angle_deg`, `rpm`, `feed_mm_min`, `plunge_mm_min`,
`reference_edge`, `rear_offset_mm`, `end_clearance_mm`, `auto_long_side`, `gola_profile`, `gola_corner`, `notch_depth_mm`, `notch_height_mm`, `profile_points`,
`tool_strategy`, `path_points`, `closed`, `start_depth_mm`, `front_model_code/name`, `front_feature`, `front_surface`, `system32_pair_id`, `system32_rail`,
`assembly_face`, `interior_face_method`, `side_index`, `hinge_side`, `opening_side`, `hardware_preset`, `hardware_source`, `mechanism_linked`, `target_front_code`,
`auto_plan_key`, `cad_moved`, `machine_capability_pending`, `requires_other_setup`.

### 4.2 Machine profile
```json
{"id":"biesse","maker":"BIESSE","family":"Rover / Brema / Skipper / Klever / Rover Plast","controller":"bSolid / BiesseWorks",
 "type":"P2P / Nesting / Vertical","verification":"bridge","bridge":"bSolid / BiesseWorks",
 "formats":["AJIR","DXF","CSV","CIX","BPP","AJ_CAM_PACKAGE"],"default_format":"DXF","native_formats":["CIX","BPP"],
 "faces":["TOP","BOTTOM","LEFT","RIGHT","FRONT","BACK"],"ops":["DRILL","…","FRONT_POCKET"],
 "simulator":{"mode":"P2P_BORING_HEAD_ATC","default_boring_head":"BIESSE_BH10","hinge_tool_source":"ATC","top_drill_source":"BORING_HEAD","edge_drill_source":"HORIZONTAL_HEAD","optimize_tool_changes":true}}
```

### 4.3 Head setup (pref `AJ_CNC_MACHINE_HEAD_SETUP_V1`)
```json
{"machine_id":"biesse","machine_label":"BIESSE — Rover …","status":"STARTER_VERIFY_MACHINE","pitch_mm":32.0,
 "fixed_slots":[{"spindle_id":"VX1","bank":"V_X","orientation":"VERTICAL","axis":"X","offset_mm":-64,"tool_id":"DRILL_5","diameter_mm":5.0,"role":"SYSTEM32","enabled":true},
                {"spindle_id":"HX8","bank":"H_X","orientation":"HORIZONTAL","axis":"X","offset_mm":0.0,"tool_id":"H_DRILL_8","diameter_mm":8.0,"role":"MINIFIX_EDGE","enabled":true}],
 "atc_slots":[{"slot":"T01","tool_id":"HINGE_35","diameter_mm":35.0,"kind":"HINGE_BIT","role":"HINGE_CUP","enabled":true}],
 "rules":{"prefer_fixed_drill_head":true,"hinge_cup_source":"ATC","routing_source":"ATC","back_groove_source":"ATC","fallback_drill_source":"ATC"}}
```

### 4.4 Production profile (schema `AJ-CNC-PRODUCTION-PROFILE/1.0`)
```json
{"schema":"AJ-CNC-PRODUCTION-PROFILE/1.0","version":1,"machine_id":"biesse","status":"USER_CONFIGURED_UNVERIFIED",
 "coordinate":{"system":"X+Y+","origin":"LOWER_LEFT","rotation_deg":0,"mirror_x":false,"mirror_y":false,"apply_to_safe_exports":false},
 "optimizer":{"group_by_process":true,"group_by_tool":true,"preserve_connector_pairs":true,"minimize_tool_changes":true},
 "groups":[{"id":"EXTERNAL_CUTTING","label":"Kontur i jashtëm","family":"ROUTING","enabled":true,"order":10,"tool_mode":"AUTO","tool_id":"AUTO",
   "machine_tool_id":"AUTO","radius_comp":"AUTO_OUTSIDE","entry_mode":"MACHINE_DEFAULT","exit_mode":"MACHINE_DEFAULT","feed_mode":"TOOL_RECIPE",
   "feed_mm_min":0.0,"plunge_mm_min":0.0,"rpm":0,"allowance_mm":0.0,"z_offset_mm":0.0,"direction":"AUTO","step_percent":100.0,"slot_as_pocket":false,
   "blind_cycle":"MACHINE_DEFAULT","through_cycle":"MACHINE_DEFAULT","drill_speed":"MACHINE_DEFAULT","drill_to_pocket_threshold_mm":0.0,"notes":"…"}],
 "layer_compatibility":{"scan_enabled":true,"accept_ajcnc":true,"accept_abf_aliases":true},"source":"AJ_CNC_PRODUCTION_CONTROL"}
```

### 4.5 Connector recipe
```json
{"id":"HAFELE_MINIFIX15_M200_B34_5","manufacturer":"HAFELE","family":"Minifix 15 + M200","label":"Häfele Minifix 15 + M200 — B34 / Ø5",
 "status":"CATALOG_GEOMETRY_PARTIAL_DEPTH_VERIFY","housing_diameter_mm":15.0,"housing_depth_mm":14.0,"housing_depth_for_thickness_mm":19.0,
 "b_mm":34.0,"edge_bore_diameter_mm":8.0,"edge_bore_depth_mm":34.0,"mate_pilot_diameter_mm":5.0,"mate_pilot_depth_mm":11.5,"source_note":"…"}
```

### 4.6 Studio payload (Ruby → UI, `cnc_studio_payload`)
`{schema, cnc_build, version, resolver:'SKETCHUP_WORKPLACE_V1_2_PRODUCTION_PLUS_REGISTRY', project, cabinets[{pid,position,name,code,source,parts}],
parts[row payload], cabinet_scene[{pid,position,name,parts[{pid,code,name,role,part_id,operations(count),corners[8][3],polygons[[x,y,z]…],mesh_limited}],bounds{min,max},source}],
machines, boring_head_presets, cam_programs, cam_bridges, operation_defaults, connector_recipes, front_models[{code,name,family}], tool_library, head_setup,
selected_cabinet_pid, summary{cabinets,parts,pieces,operations,barcodes,machines,cam_programs,tools,operation_types}, industrial_feature_recipes, industrial_benchmark_systems, industrial_feature_engine}`.
Row payload: `{pid, entity_pid, position, cabinet, code, name, role, material, decor, length, width, thickness, quantity, part_id, barcode, barcodes[], cnc_revision, cnc_storage ENTITY|CABINET_REGISTRY|NONE|ERROR, operations[], hardware_link{kind:'HINGE',opening_side,preset_code,count,source,manufacturer,model}, front_cnc{model_code,…}}`.

### 4.7 Postprocessor lab manifest (`profile.json`)
```json
{"machine_id":"homag_weeke","validation_status":"SAMPLE_PARSED","generator_ready":false,
 "samples":[{"sample_id":"uuid","role":"VERTICAL_DRILL","name":"side_drill.mpr","path":"…/samples/20260913_101500_ab12cd34ef_side_drill.mpr",
   "source_path":"D:/CAM/side_drill.mpr","imported_at":"…","read_only_original":true,"known":{"x":"37","depth":"12"},"note":"",
   "analysis":{"extension":".mpr","size":4210,"sha256":"…","binary":false,"format_guess":"WOODWOP/MPR","line_count":118,"line_ending":"CRLF",
     "markers":["X","Y","Z","DEPTH","TOOL","MPR"],"known_value_hits":{"x":[41,57],"depth":[42]}}}],
 "coverage":{"required":["VERTICAL_DRILL","HINGE","GROOVE","TOOL_CHANGE","HORIZONTAL_DRILL"],"covered":["VERTICAL_DRILL"],"missing":["HINGE","GROOVE","TOOL_CHANGE","HORIZONTAL_DRILL"],"ready":false},
 "learning":{"generated_at":"…","sample_count":1,"groups":[{"role":"VERTICAL_DRILL","extension":".mpr","samples":1,"static_lines":[],"variable_lines":[],"unknown":["Duhet të paktën 2 sample …"]}]},
 "reference_packs":[], "operator_note":"", "updated_at":"…"}
```

### 4.8 Process queue row / Smart Minifix response
Queue row: `{sequence, enabled, group_id, group_order, part_id, barcode, position, cabinet, part_code, part_name, operation_index, operation_id, type, face, source_x_mm, source_y_mm, machine_x_mm, machine_y_mm, depth_mm, tool_id, machine_tool_id, tool_mode, machine_unit, radius_comp, entry_mode, exit_mode, direction, feed_mode, feed_mm_min, plunge_mm_min, rpm, machine_id}`.
Smart Minifix response: `{ok, applied, edge, recipe, connection_group_id, positions[], warnings[], host{code,name,entity_pid}, target{…}, parts[2 row payloads], operations[3·n], validations[], persisted_roles{cid:[…]}, edge_bore_saved, mouse_placed?, click{x_mm,y_mm}?, connection_s_mm?}`.

---

## 5. Known defects / quirks found in the source (do not port blindly)
1. `cnc_setup_sheet_html` is called (`cnc.rb:2285`) but **defined nowhere** in the archive ⇒ every job export would raise `NoMethodError` after writing most files (CNC was gated in 1.8.10, so possibly never noticed). Re-implement the setup sheet.
2. The whole studio is unreachable: `open_cnc_machining_studio` shows a "coming soon" box (`pro.rb:996`).
3. Dialog title says v1.8.0, build constant says 1.8.2, comment says 1.8.1.
4. Generic ISO writer has no tool change, spindle, feed or work offset; it ignores BOTTOM/edge and rectangles (raises in export).
5. Base exporter with `pid` but no `code`/`entity_pid` exports all rows, while the v1.8 audit wrapper filters by `pid` — inconsistent scopes.
6. `cnc_production_control_payload` filters by `pid+code` only (no `entity_pid`), so duplicate-code panels are shown together; preflight also builds an unused `[pid,code]` index.
7. Process-queue coordinate transform is never applied to output (`apply_to_safe_exports` is stored but unused).
8. Layer audit expects `row['entity']`, which rows do not carry ⇒ the audit is effectively always empty.
9. AUTO face heuristics depend on English/Albanian substrings in role/name (left/majt, right/djatht, bottom/fund, top/tavan, shelf/raft, side/ansor, front/door/der, drawer/sirtar, traverse/travers, gola).
10. Hinge plate `front_offset = 37` is measured from the side's local Y=0, which is assumed to be the front edge.

---

## 6. Port notes checklist
- CNC-001 Model operations as a typed IR (`AJ-CNC-IR/1.0`) attached to a stable physical part id, never to a display code.
- CNC-002 Implement the 6-face naming (TOP/BOTTOM/LEFT/RIGHT/FRONT/BACK) with panel-local X=length, Y=width, origin lower-left of TOP.
- CNC-003 Edge ops: `x` = along edge (W for LEFT/RIGHT, L for FRONT/BACK), `y` = in thickness (default T/2).
- CNC-004 Derive the local U/V/T basis from the panel bbox (T = smallest) and keep world↔panel transforms for mate projection.
- CNC-005 Port the 42-entry operation catalog with all defaults from §2.5 as data, not code.
- CNC-006 Port the 42-tool library and keep `tool_id` (library) separate from `machine_tool_id` (controller).
- CNC-007 Implement AUTO face / AUTO tool / AUTO position exactly as §2.6, all user-overridable (AUTO/MANUAL per field group).
- CNC-008 Op ids `OP-<12hex>`, feature ids `FT-<10hex>`, Part ID `AJP-<SHA1[16]>`, barcode `AJC-<SHA1[12]>[-Cnn]`.
- CNC-009 Duplicate production codes are legal: resolve by entity id; refuse ambiguous matches.
- CNC-010 Persist ops per part with revision counter; fallback cabinet-level registry keyed `code|role|LxWxT`.
- CNC-011 Every multi-panel write is one atomic transaction (undo step) with abort on error.
- CNC-012 System32: `N=floor((L−start−end)/pitch)+1`, rails at `edge` and `W−edge`, both sides, shared `pair_id`, interior face via cabinet centroid.
- CNC-013 Re-apply System32 replaces only its own generated ops (source tag).
- CNC-014 Hinges: side only from front `opening_side` → hardware config → hinge hardware entity; otherwise warn, never guess.
- CNC-015 Hinge cup centre = Ø/2 + edge distance (22.5), offsets 100/100, count by height thresholds 900/1500/2200.
- CNC-016 Hinge plates on the matching carcass side, Ø5, 37 mm from front, same count/pitch; resync removes stale auto hinge ops.
- CNC-017 Minifix = one connector entity with 3 roles (CAM_HOUSING, EDGE_BORE, MATE_PILOT) sharing `connection_id`.
- CNC-018 Minifix cam position from edge distance B; edge bore at mid-thickness; pilot projected through real geometry.
- CNC-019 Minifix AUTO edge via geometric contact score (<30 mm), positions `m + i(span−2m)/(n−1)`.
- CNC-020 Minifix IDs deterministic from seed (`MFG-`, `CN-`), mouse placements add a uuid so each click is unique.
- CNC-021 Minifix is design-first: machine capability issues become setup warnings, geometry errors block.
- CNC-022 After writing a Minifix, read back and require 3/3 roles before committing.
- CNC-023 Linked MOVE: dragging any Minifix role recomputes all three.
- CNC-024 Provide Minifix Health audit (complete / missing / duplicate / orphan).
- CNC-025 Port the 5 factory connector recipes + user presets (B, Ø, depths) flagged "verify hardware".
- CNC-026 Back groove follows the long side; params `reference_edge`, `rear_offset_mm`(10), `end_clearance_mm`(5), LONG_EDGE_1/2 flip.
- CNC-027 GOLA notch modifies the stock outline (4 corners), stores `profile_points`, depth = T, through, manual cutter.
- CNC-028 DXF and all previews must use the same outline function (GOLA polygon) — single source of truth.
- CNC-029 Front toolpaths generated from the front model catalog (frames/splits/pocket/motifs) with the scale formulas in §2.11.
- CNC-030 Front face AUTO/FRONT→TOP, BACK→BOTTOM; read-back verify feature ids.
- CNC-031 Auto Plan with flags shelf/minifix/hinge/back_groove/gola/force_gola; upsert by `auto_plan_key`.
- CNC-032 Industrial recipes (11) as named macros over the same generators; add feature_family / setup_group metadata.
- CNC-033 Machine catalog (96 profiles) as JSON data with formats, native formats, faces, ops, verification level.
- CNC-034 CAM catalog (16) as reference data; "safe bridge" = DXF.
- CNC-035 Native formats stay blocked unless a verified, machine-tested adapter exists; never rename extensions.
- CNC-036 DXF writer: R12 ASCII entities, layer naming `<TYPE>_D<Ø>_Z<depth>_<FACE>` etc., sanitized ≤80 chars.
- CNC-037 Per-face DXFs (edge faces as W×T or L×T sheets) plus FACE_DXF_MAP.csv.
- CNC-038 Operation CSV with the exact 30-column header in §2.17.
- CNC-039 Generic ISO preview: G21 G90 G17, safe Z20, TOP only; extend with a real post layer (tool change, S/F, offsets) before use.
- CNC-040 Job package layout + BARCODE_CNC_MAP (one row per physical copy) + manifest with SHA256.
- CNC-041 Implement the missing SETUP_SHEET.html generator.
- CNC-042 Test-piece exporter (300×200×18, drill pattern + groove + pocket) for machine onboarding.
- CNC-043 Head setup per machine: fixed drill bank (banks V_X/V_Y/V_SINGLE/H_X/H_Y/H_SINGLE, offsets) + ATC slots + routing rules.
- CNC-044 Default Biesse-style bank: 5+5 vertical Ø5 at −64…64, Ø15 single, horizontal Ø8 X/Y; ATC T01–T05.
- CNC-045 Machine-unit routing (FIXED_DRILL_HEAD, FIXED_HORIZONTAL_HEAD, ATC_HINGE, ATC_DRILL, ATC_ROUTER, ATC_OR_HORIZONTAL_AGGREGATE) with Ø tolerance 0.26.
- CNC-046 Simulator plan: cycles per hole or per gang (matching pitch runs), optimize order by source → tool → face.
- CNC-047 Simulator state machine TOOL_RETURN/TOOL_PICK/HEAD_SELECT/MOVE/CUT/RETRACT/FINISH_RETURN/HOME/DONE with speed multipliers.
- CNC-048 PLAY resumes after PAUSE; STOP resets; step per cycle; speed 0.5–4×; HUD with hole n/total and gang badge.
- CNC-049 3D panel = extruded outline polygon; orbit/zoom/reset; edge bores drawn as horizontal tunnels; paths animated progressively.
- CNC-050 Cabinet 3D view from world part polygons (≤240/panel) with orbit/pan/zoom/presets/fit/explode/pick.
- CNC-051 2D editor: MOVE mode with 30 px handle pick, edge-op anchors on borders, server-side re-validation on drop.
- CNC-052 Mouse Minifix: ghost preview, snap FREE/1/5/32, click-edge = nearest edge + contact penalty, single vs continuous mode.
- CNC-053 Optimistic UI merge of returned parts, then delayed full refresh; keep active part by entity id.
- CNC-054 Validation rules of §2.21 (bounds with 0.01 tolerance, depth ≤ T+0.5 unless through, tool ≤ channel width).
- CNC-055 Production Control: 11 ordered process groups, ON/OFF filtering without deleting design ops, per-group tool override.
- CNC-056 Per-group process params (comp, entry/exit, feed mode, feed/plunge/RPM, allowance, Z offset, step %, cycles) default to machine/tool recipe.
- CNC-057 Machine coordinate transform (system sign, origin, rotation, mirror) shown in queue; decide whether to apply to outputs.
- CNC-058 Preflight blocks export on errors (dims, Part ID, barcode, op validation); warnings for material/no ops.
- CNC-059 Industrial audit blocks export on incomplete Minifix; warns on System32 rails and hinge cup/plate mismatch.
- CNC-060 Layer/tag parser (AJCNC + ABF aliases, Z/D/C tokens) as audit only; fix the missing entity link.
- CNC-061 Postprocessor Learning Lab: sample roles, byte-exact storage + SHA256, known-value hit search, static/variable line learning.
- CNC-062 Reference-folder import with extension allow-list, ≤500 files, ≤100 MB, filename role classification (multilingual regex).
- CNC-063 Status ladder DRAFT→SAMPLE_PARSED→STRUCTURE_VERIFIED→CAM_VERIFIED→MACHINE_TESTED; manual promotions require full coverage.
- CNC-064 Simple mode (8 processes + Auto Korpus, machine + format only) with an Advanced toggle exposing all labs/params.
- CNC-065 Barcode scan (base or per-copy) selects the part; "select from host app" maps the current selection to a part/cabinet.
- CNC-066 Store machine-level config (head setup, process profile) per machine id outside the project; project geometry stays in the model.
- CNC-067 Keep all Albanian UI strings in a translation table (labels in §2.5, stage texts in §2.19).
- CNC-068 Treat every hardware recipe and boring-head preset as "verify on real machine" (status fields), never as certified.
