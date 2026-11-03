# AJ Cabinet Engine — Part 2 (main.rb lines 8940–17881)

Source: `aj-archive/source/modules/armendi_cabinet_studio_pro/aj_cabinet/main.rb` (17 881 lines, module
`AJCabinetProductionSystem`, `EXTENSION_VERSION = '5.6.106'`). This document covers the **second half**
(lines 8940 → 17881). Part 1 (lines 1–8939) covers catalog/templates, cabinet builders, GOLA geometry,
hardware ops (hinge cups / System 32 / drawer runners), edges, labels/barcodes and the main dialog.
Where code in this range calls helpers from Part 1, the helper is named with its line (`→ L1234`).

All dimensions are **mm** unless noted. SketchUp internal units are inches; Ruby `x.mm` converts mm→inch
and `len.to_mm` converts back. A port should work in mm throughout.

---

## 1. Overview

The second half contains the "production" layer of the extension:

| Area | Lines | Summary |
|---|---|---|
| Material library (user images, linked folders, Component Finder bridge) | 8895–9480 | Image-texture material database, import/delete, apply to a cabinet role |
| Quick editor (selected cabinet) | 9479–9660 | Small HtmlDialog with materials/GOLA/dims/accessories |
| Material Editor PRO | 9662–9948 | Full material browser per role, structure (physical material) profile |
| CNC Front Generator PRO | 9946–11165 | 201 decorative MDF door models, real 3D pocket/groove milling on door faces |
| Front Editor / Generator PRO | 11167–11328 | Per-front width/height/inset/anchor/corner overrides |
| GOLA drawer editor | 11329–11520 | Horizontal-GOLA front stack editor (drawer/door rows, gaps, drawer box) |
| Standard drawer editor | 11521–11632 | Same for non-GOLA cabinets |
| Module editors (12 kinds) | 11633–11908 | One dialog per function (dims, edge, handles, legs, hardware, transform, gola, production, accessories, column) |
| Part quick editor | 11909–11995 | Per-panel dialog (dims, hardware, LED groove, back shrink) |
| Open/close animation | 11996–12355 | Hinge/drawer/AVENTOS lift motions, 16-frame smoothstep animation |
| Selection & app observers, context menu | 12356–12470 | Auto-opens quick editors on selection |
| Production BOM (`dynamic_parts_for`) | 12471–13005 | Authoritative part rows for every cabinet type |
| Material identity, requirements, cut list | 13006–13141 | Grouping keys, `cut_list_data` |
| GOLA linear optimisation | 13142–13187 | First-fit-decreasing 1D bar cutting |
| HTML print reports | 13188–14572 | Requirements, ABS, assembly, technical exploded, Shop Drawing A3/A4, packing, hardware, material, CNC ops, production, summary cut list, cut list, nesting |
| DXF batch (per panel) | 14255–14281 | Rectangle LWPOLYLINE per physical piece |
| Accessories (worktop/backsplash/sink) | 14574–14627 | Adds geometry + BOM rows |
| Machine material DB | 14629–14941 | Per-machine material names + alias mapping, REAL production-material mode |
| Machine Export Center | 14943–17095 | 33 saw profiles; CSV/PTX/XML/NCR/HHA/DXF/TXT/JSON/HTML; template learning |
| Core exports | 17096–17351 | Cut List CSV, BOM CSV, CNC JSON V2, project JSON V5 export/import, SKP, offer bundle, nesting CSV/DXF |
| Offers | 17353–17409 | Stored in model attribute, printable HTML |
| LayOut Production Set | 17423–17809 | `.layout` + PDF via LayOut Ruby API |
| Menu / toolbar / boot | 17811–17881 | Extension menu, toolbar, observer install |

**Important port note:** the **sheet nesting algorithm itself is not in main.rb** — it runs in
`ui/index.html` (JavaScript). Ruby only receives the finished nesting result (`data`) for reports and
exports (see §3.9). Per `REPORTS_OPTIMIZATION_MIGRATION_V0173.txt`: AUTO mode = MaxRects + Guillotine,
4 sort orders, 3 MaxRects heuristics, 2 sheet orientations; best candidate chosen by overflow, sheet
count, waste, largest remnant and fragmentation; kerf + physical trim; grain lock = no rotation.

### 1.1 Entry points in this range

#### Main dialog callbacks (registered in Part 1, L990–1184, implemented here)

| Callback | Ruby method → line | Purpose |
|---|---|---|
| exportCutListCsv | `export_cutlist_csv` 17103 | Full cut list CSV |
| exportBomCsv | `export_bom_csv` 17118 | Grouped BOM CSV |
| exportCncJson | `export_cnc_json` 17145 | `AJ_CABINET_CNC_V2` JSON |
| exportProjectJson / importProjectJson | 17190 / 17197 | Project file V5 |
| saveComponentSkp | `save_component_skp` 17221 | Save definition as .skp |
| saveOffer / deleteOffer / printOffer | 17364 / 17376 / 17385 | Offers |
| openDataFolder | 17411 | Opens `%LOCALAPPDATA%\AJ_Cabinet_Production_System` |
| getProjectOfferBundle | `offer_project_bundle` 17233 | Auto offer lines from BOM |
| exportGolaOptimizationCsv | 13175 | GOLA bar optimisation CSV |
| exportNestingCsv / exportNestingDxf | 17277 / 17291 | Nesting result exports |
| printNestingReport | 14407 | Cut List + Nesting PRO HTML |
| importUserMaterial / importUserMaterialFolder | 9215 / 9239 | Material library import |
| applyUserMaterial | 9387 (and `apply_user_material_to_project` 9274) | Apply texture to role |
| deleteUserMaterial / deleteUserMaterialFolder / deleteAllUserMaterialFolders | 9298 / 9311 / 9328 | Library deletion |
| setGolaFinish | 9451 | GOLA profile colour |
| openModuleEditor / openGolaDrawerEditor / openStandardDrawerEditor | 11638 / 11398 / 11575 | Editors |
| openRoleMaterialFinder | 11839 | External Material Finder for role |
| printCutListReport / printSummaryCutListReport / exportSummaryCutListCsv | 14389 / 14354 / 14374 | Cut lists |
| printAbsReport / printRequirementsReport / exportRequirementsCsv | 13260 / 13209 / 13243 | Material requirements |
| printAssemblyReport / printTechnicalExplodedReport / printTechnicalShopDrawingReport | 14113 / 13446 / 13993 | Technical reports |
| printPackingReport / printProductionReport / printHardwareReport / printMaterialReport / printCncOperationsReport | 14156 / 14283 / 14207 / 14227 / 14243 | Reports |
| openHardwareSource | 14187 | Opens preset `source_url` |
| exportDxfBatch | 14259 | One DXF per panel copy |
| openMachineExportCenter | `show_machine_export_center` 14969 | Saw export dialog |
| addWorktopAccessory / addBacksplashAccessory / addSinkAccessory | 14589 / 14603 / 14615 | Accessories |
| machineMaterialsStatus / importMachineMaterialFile / importMachineMaterialFolder / saveMachineMaterialAlias | 14653 / 14741 / 14749 / 14821 | Machine material DB |
| generateLayoutProductionSet / openLastLayoutSet / openLayoutOutputFolder | 17708 / 17796 / 17683 | LayOut |

#### Dialogs owned by this range (HtmlDialog, callback names in JS → Ruby)

| Dialog (file) | Opener | Callbacks |
|---|---|---|
| Quick editor `ui/quick_editor.html` (620×760, key `AJCabinetQuickEditor_v560`) | `show_quick_editor` 9596 | bootQuick, importQuickMaterial, importQuickMaterialFolder, deleteQuickMaterialFolder, deleteAllQuickMaterialFolders, applyQuickMaterial, setQuickGolaFinish, applyQuickRoleClasses, updateQuickCabinet, addQuickWorktop, addQuickBacksplash, addQuickSink, openFullEditor, openQuickModule(kind), toggleQuickCabinet. JS entry: `window.AJQuick.boot(payload)` |
| Material Editor PRO `ui/material_editor.html` (1240×820) | `show_material_editor` 9847 | bootMaterialEditor, refreshMaterialEditor, materialEditorRoleChanged, requestMaterialEditorPreviews({ids≤32}), importMaterialEditorOne, importMaterialEditorFolder, linkMaterialEditorFolder, unlinkMaterialEditorFolder({path}), applyMaterialStructure, applyMaterialEditor, openGlobalMaterialFinder. JS: `window.AJMat.boot/receivePreviews/structureApplied/applied/fail` |
| CNC Front Generator `ui/cnc_front_editor.html` (1050×760) | `show_cnc_front_editor` 11126 | bootCncFront, applyCncFront, removeCncFront. JS: `loadCncData(payload)`, `cncActionResult(res)` (payload pushed at 0.12 s and 0.45 s) |
| Front Editor `ui/front_editor.html` (980×760) | `show_front_editor` 11211 | bootFrontEditor, selectFrontInModel(code), applyFrontEditor, applyFrontStyleAll, resetFrontEditor(code). JS: `window.FrontEditor.boot/fail` |
| GOLA drawer editor `ui/drawer_gola_editor.html` (1040×800) | `show_gola_drawer_editor` 11398 | bootGolaDrawer, applyGolaDrawer, resetGolaDrawer. JS: `window.GD.boot/applied/error` |
| Standard drawer editor `ui/drawer_standard_editor.html` (1080×820) | `show_standard_drawer_editor` 11575 | bootStandardDrawer, applyStandardDrawer, resetStandardDrawer. JS: `window.SD.*` |
| Module editor `ui/module_editor.html` (per kind) | `show_module_editor` 11638 | bootModule, applyModuleUpdate, applyModuleGola, applyModuleGolaFinish, applyModuleRoleClasses, applyModuleMachineMaterials, applyModuleEdgeDrafts, toggleModuleCabinetOpen, moduleRotate(deg), moduleMove({dx,dy,dz,mode}), moduleFloor, moduleMirror(axis), openRoleMaterialFinder(role), applyModuleHardware, clearModuleHardware, openModuleHardwareSource, addModuleWorktop/Backsplash/Sink. JS: `window.AJModule.boot/fail/edgeCommitDone` |
| Part quick editor `ui/part_quick_editor.html` (610×760) | `show_part_quick_editor` 11932 | bootPartQuick, savePartQuick, applyPartQuickDimensions, applyPartQuickHardware, addLedGroove, shrinkBackQuick, openFullPartEditor. JS: `window.AJPart.boot/fail` |
| Machine Export `ui/machine_export.html` (1260×790) | `show_machine_export_center` 14969 | mx_ready, mx_refresh, mx_generate, mx_convert, mx_learn_sample, mx_template_status, mx_template_delete, mx_template_clear, mx_template_relearn, mx_template_tested. JS: `MX.load/done/converterDone/learned/templateStatus/fail` |

`openQuickModule(kind)` routing (9633): `wardrobe` → `WardrobeDesignerPro.show`, `doors` → `DoorEditorPro.show`,
`corner` → `CornerCabinetEditorPro.show`, `custom_parts` → `CustomCabinetPartEditorPro.show`,
`structure` → selects instance + `ArmendiCabinetStudioPro.open_structure_editor`, `gola_drawers` →
GOLA drawer editor, anything else → `show_module_editor(kind)` (`materials` → Material Editor, `fronts` → Front Editor).

#### Context menu (12446) — submenu "AJ Cabinet" on a selected cabinet
Redakto komponentin (main dialog 'builder'), Materiale / GOLA / Doreza / Dimensione (quick editor),
Ruaj si .SKP, Hap brendësinë / fshih frontet (`set_front_visibility(pid,false)`), Mbyll / shfaq frontet,
Rrotullo 90° majtas/djathtas (`rotate_cabinet(pid, ±90)`), Pasqyro majtas/djathtas (`mirror_cabinet(pid,'x')`),
Vendos në dysheme (Z=0) (`place_on_floor`).

#### Menu & toolbar (17811–17862)
Menu `Extensions › AJ Cabinet Production System`: Hap sistemin, Katalogu 3486+ (`catalog`),
Korpuset / Editor (`builder`), Dizajni 3D (`design`), Materialet (`materials`), Pajisjet industriale (`hardware`),
Cut List / BOM (`cutlist`), Nesting (`nesting`), Ofertat (`offers`), LayOut Production Set, Hap LayOut
Production Set të fundit, Hap folderin e LayOut Production Sets, Raportet / CNC (`reports`).
Toolbar (via `::AJStudioPro.module_toolbar`): same tabs; icons `icons/<base>_24.png`/`_32.png`
(aj_main, aj_catalog, aj_editor, aj_materials, aj_cutlist, aj_nesting, aj_offers).
Boot (17866): if not `EMBEDDED_MODE` → build menu, toolbar, context menu; always install selection observer
and `AJAppObserver` (re-installs selection observer on new/open model).

---

## 2. Features

### 2.1 Material library (8895–9480)

Material record sources merged by `user_materials(load_finder)` (9139) and `material_editor_library_rows` (9728):

| Source | id prefix | Origin |
|---|---|---|
| Packaged defaults | `DEFAULT-` | `default_materials` (→ L8880), dir `assets/materials/default`; 10 base colours, undeletable folder "Ngjyrat bazë" |
| Indexed user imports | `MAT-YYYYMMDDhhmmss-XXXXXX` | `materialet_perdoruesit.json` |
| Managed folder rescan | `LOCALSCAN-<sha1(path)>` | recursive scan of `USER_MATERIAL_DIR` (recovery if index is damaged) |
| Linked folders | `FOLDER-<sha1>` / `ROOT<i>-<sha1>` | `material_library_folders.json`, scanned live every refresh |
| Component Finder (external plugin) | `CFMAT-<sha1(path)>` | `::ArmendComponentFinder.material_manager.materials` |

- Accepted image extensions: `.jpg .jpeg .png .webp` (import dialog accepts only jpg/jpeg/png).
- De-duplication key = lower-cased expanded file path; first occurrence wins (defaults, direct scans first).
- Display name = file stem with `_`/`-` → space, whitespace collapsed. Folder label = `<root name> / <relative dir>`.
- Import one (9215): inputbox [name, folder (default "Biblioteka ime"), code]; copies file to
  `USER_MATERIAL_DIR/<folder sanitised [\\/:*?"<>|]→_>/<id><ext>`.
- Import folder (9239): recursive; skip if signature `[folder, name.downcase, code.downcase]` already exists.
- Link folder (8960): directory picker, fallback = pick an image and use its parent dir; also appended to
  Component Finder setting `material_libraries`.
- Preview (9171): base64 data-URI, guarded ≤ 24 MB per file, cache key `path|size|mtime`, LRU ≤ 96 entries.
- Delete folder: confirm dialog; only user records (not DEFAULT/CFMAT/FOLDER/LOCALSCAN); `rm -rf` limited to inside `USER_MATERIAL_DIR`.

**SketchUp material creation** (9343): name `"AJ • <folder> • <code> • <name>"`; texture = file; else colour from `hex`.
External Finder path (11851): `"AJ Finder • <parent folder> • <stem>"`.

**Role → part matching** `role_matches_group?(role, part_role)` (9360):

| UI role | Matching part roles |
|---|---|
| front | `Front` |
| back | `Back` |
| plinth | `Plinth` |
| filler | `FillerPanel` |
| gola | `GolaAssembly`, `GolaProfile` |
| legs | `HardwareFoot` |
| body | everything else except Front, Back, Plinth, FillerPanel, Gola*, GlassPane, GlassFrameStile, GlassFrameRail, ApplianceVolume, `Hardware*` |

`MATERIAL_ROLES = body front back plinth filler gola legs`.

**Apply material** (`apply_user_material` 9387): request `{pid, material_id, role, orientation: 'horizontal'|'vertical',
mode: 'stretch'|'real', scale (>0, default 1), save_project, apply_all}`. Steps:
1. make instance unique; collect part entities whose `PART_DICT.role` matches;
2. if Component Finder manager exists → `position_material_on_entities(targets, mat, orientation, scale, mode, scope:'definition')` (UV mapping), else plain recursive paint;
3. for each BOM row of that role write `part_overrides_json[code].visual_material/visual_color`;
4. write `role_texture_materials_json[role] = {id, visual_material, name, orientation, mode, scale}`;
5. set `plinth_visual_material` / `filler_visual_material` / `gola_visual_material` as applicable;
6. if `profile_finish_code == 'FRONT'` also paint GOLA profiles with the front material; if `handle_finish_code == 'FRONT'` paint `HardwareHandle`.
`apply_user_material_to_project` loops over every cabinet and also persists the project role texture
(`save_project_role_texture` → L673).

**GOLA finish** (`set_gola_finish` 9451): `code` ∈ `GOLA_FINISH_OPTIONS` (fallback `ANOD`); writes
`profile_finish_code`, `profile_finish`, clears `gola_visual_material`; paints `GolaAssembly/GolaProfile` with
`AJ_GOLA_PROFILE_<name>` coloured `GOLA_FINISH_COLORS[code]` (default `#AEB3B6`) or, for `FRONT`, the
front material (fallback `AJ_GOLA_PROFILE_FRONT #D7D7D7`).

### 2.2 Quick editor payload (`quick_payload` 9492)
Returns for the selected cabinet: pid, name, code, source, category, cabinet_type, `is_corner` (regex on
code/name/category/type), width/height/depth (live bounding dims for Component Finder cabinets),
panel_thickness_mm, back_* (mount mode default `external`, groove depth, inset 8, calculated W/H),
door gap settings (single/double gap 4.0, split side/centre 4.0, split right default = split side, top/bottom gap 3.0),
column_* (bottom section, lower front height, lock total height true, compensation `TOP_FRONT_AUTO`),
gola_* (enabled, orientation, side `auto`, mount mode, vertical side recess false/18, vertical profile inset 18,
width, lateral inset, front auto width (default true for vertical GOLA cabinets), left/right reveal 2,
manual/target width, `is_gola_drawer_editable` = source gola && horizontal, profile system `AJ_STANDARD_CLEAN`,
finish code `ANOD`, front extension 15), plinth (thickness 18, material, enabled false, height 100, setback 60),
legs (height 100, count 4), filler (side none, thickness 18, depth 0, to_floor false, material "Iverpllak melamin"),
handle (enabled false, model `H03`, finish `INOX`, position/side auto, offset 45, top/side offset, custom length 0, rotation 0),
`role_presets`, `role_materials` (project profile if production mode = `real`, else definition `role_materials_json`),
`production_material_mode`, `production_material_machine`, `role_textures`.

`wardrobe_definition?` (9479): true if `AJ_WARDROBE_DESIGNER_PRO.wardrobe_editor_enabled` or text contains
garder/dollap/wardrobe/closet/armoire/schrank.

### 2.3 Material Editor PRO (9662–9948)
Payload (`material_editor_payload` 9795): cabinet info, `shelf_count`, column info, `role`, `role_map`
(role_texture_materials_json), `structure_profile` (definition role material profile), `project_structure_profile`,
`materials` (light rows: id, name, folder, manufacturer, collection, code, thumbnail, url, source),
`linked_folders`. Previews are lazily requested in batches of ≤ 32 ids. `applyMaterialStructure` applies the
physical-material structure (`apply_role_materials` / `apply_role_materials_to_project` from Part 1;
message: "Korpus / MDF fronte / HDF shpinë / Cokëll").

### 2.4 CNC Front Generator PRO (9946–11165)

Purpose: apply one of **201 decorative milling models** to door fronts as *real geometry* (push-pull pockets),
reversibly, project-wide batch.

**Catalogue schema** `CNC_FRONT_MODELS` (inline JSON at L9951; codes "001"…"201"):
```json
{"code":"001","name":"Klasike Tradicionale 57 mm","family":"Klasik Industrial","description":"…",
 "frames":[[inset_mm, rail_mm, depth_mm], …],
 "splits":[["v"|"h", ratio, rail_mm, depth_mm], …],
 "motifs":[[kind, p1, p2, p3, p4], …],
 "panel_pocket":{"shape":"rect|soft_arch_top|cathedral|soft_arch_bottom|soft_arch_both","border_mm":57.2,"rise_mm":42,"depth_mm":6},
 "motifs_on_panel": true|false, "industrial_note":"…"}
```
Families: Klasik Industrial, Modern, Panel, Shaker, Hark, Katedrale, Premium, Gjeometrik, Vija, Sirtar,
Vija Vertikale/Horizontale, Diagonal, Lamela, Chevron, Kombinuar, Shaker Special, Gjeometrik Premium,
Hark Premium, Modern CNC, Vija CNC. 32 models have `panel_pocket`, 20 have `motifs_on_panel`.

Motif kinds and parameter meaning:

| kind | spec | meaning |
|---|---|---|
| `diamond`, `x` | `[kind, inset, rail, depth]` | rhombus through edge mid-points / two diagonals |
| `soft_arch_top`, `cathedral_top`, `soft_arch_bottom` | `[kind, inset, rail, rise, depth]` | 24-point arch polyline |
| `flutes_v`, `flutes_h` | `[kind, count, inset, rail, depth]` | parallel grooves (adaptive count) |
| `flutes_diag_pos`, `flutes_diag_neg` | same | diagonal grooves, slope = ±(t−b)/(r−l), span = 1.75·(t−b) |
| `chevrons_up`, `chevrons_down` | same | V lines, amplitude = min(step·0.62, (t−b)·0.12) |
| `fan_top`, `fan_bottom` | `[kind, count≥3, inset, rail, depth]` | rays from bottom/top centre to evenly spaced points |

Pass count (`cnc_model_pass_count`): frames + splits + 1 (pocket) + per motif (`x` = 2; flutes/fans/chevrons = count; else 1).

**Front detection** (`cnc_front_candidate?` 9981): group/component with role `Front` or smart_role door/front or
name contains dera/derë/door/front; excluded: Hardware*, Back, Shelf, SideLeft/Right, drawer fronts
(`drawer_front_entity?`: role Drawer or name sirtar/drawer or code contains DRAW / FRONT-S). Fallback for
untagged imports: name matches door/front and sorted bbox dims satisfy thinnest ≤ 45, middle ≥ 80, largest ≥ 120.

**Surface detection** (`cnc_front_surface_info` 10228): collect faces recursively; keep faces with area ≥ 60 %
of the largest; pick the one with minimal cabinet-space Y (front faces −Y), tie-break by |normal.y|. UV basis
from the outer loop edges (dirs deduplicated when |dot|>0.985); height axis = direction most aligned to world Z,
width axis = the most horizontal remaining one, orthogonalised. UV envelope from all coplanar faces
(|dot normal| ≥ 0.985, plane distance ≤ 0.15 mm) → `w0,w1,h0,h1`.

**Application algorithm** (`cnc_apply_model_to_front!` 10883):
```
w,h        = face envelope size; abort if ≤ 1 mm
scale         = clamp(min(w,h)/500, 0.24, 1.55)
profile_scale = clamp(scale, 0.55, 1.15)
safe_margin   = min(8 mm, min(w,h)·0.08)
thickness     = thinnest local bbox dim
shallow_max   = clamp(thickness·0.28, 0.8, 4.0) mm
deep_max      = clamp(thickness·0.48, 1.0, 9.0) mm
FRAMES: inset = max(min(fr[0]·scale, min(w,h)·0.22), safe_margin)
        rail  = max(min(fr[1]·scale, min(w,h)·0.10), 0.8)
        depth = min(max(fr[2]·profile_scale, 0.45), shallow_max)
        4 strips (stiles full height, rails trimmed between stiles), r = min(rail, 0.22·w, 0.22·h);
        each strip cut separately; retry at 82 % around centroid on failure.
SPLITS (only if no panel_pocket): ratio clamp 0.08..0.92, rail = max(sp[2]·scale,0.8),
        inset = min(max(42·scale, safe_margin), min(w,h)·0.18), centred strip of width rail.
PANEL POCKET: border = min(max(border_mm,18), min_side·0.34); field must be > 20 mm each way;
        rise = min(max(rise_mm,20), field_h·0.30); arch = 33 samples of sin(πt) (cathedral: sin^0.55);
        depth = min(max(depth_mm,0.8), deep_max). Motifs with motifs_on_panel route on the pocket floor
        (surface offset by −depth along normal).
MOTIFS: depth = min(max(mo[4]·profile_scale,0.45), shallow_max); each path segment becomes a strip polygon
        of width rail (retry at 72 %, min 0.55 mm); flute rail clamp 0.65..8 mm; inset ≤ 0.22·min(w,h).
```
**Adaptive pitch** (physical spacing constant across door sizes; reference door 595 × 716):
```ruby
reference_span = %w[flutes_v flutes_diag_pos flutes_diag_neg].include?(kind) ? 595.0 : 716.0
pitch   = max(reference_span - 2*inset, 20) / (n + 1)
count   = clamp((actual_usable_span / pitch).round - 1, 1, 120)
```
Cutting = imprint polygon edges on the face plane, find new faces whose centroid lies inside the polygon,
`pushpull(-depth)`; groove faces receive the **same material as the door face** (no shadow material).
If any planned pass fails → restore from backup and raise ("Modeli … nuk u krijua komplet").

**Reversibility**: before first cut a backup definition `AJ_CNC_ORIGINAL_FRONT_<pid>_<unix>` is created
(attribute `cnc_backup_source = ARMENDI_CNC_FRONT`) and its name stored on the front
(`cnc_backup_definition`). Every apply first restores the backup; remove = restore + delete `cnc_*` attributes
(legacy: erase children with role `CNCDecoration`).

Attributes written on the front (`PART_DICT`): `cnc_model_code, cnc_model_name, cnc_generator
('ARMENDI_CNC_FRONT_V5634_PROJECT_BATCH_ADAPTIVE_PITCH'), cnc_front_width_mm, cnc_front_height_mm,
cnc_toolpath_mode ('INDUSTRIAL_PROFILE_PANEL_AND_GROOVE'), cnc_groove_depth_mm, cnc_visual_mode,
cnc_front_face_mode, cnc_cut_count, cnc_profile_passes, cnc_adaptive_pitch, cnc_pattern_repeat_json
([{kind,count,pitch_mm,inset_mm}]), cnc_panel_border_mm, cnc_panel_depth_mm`. Cabinet: `DICT.cnc_front_last_model`.
`cnc_groove_depth_for(model)` = clamp(max of all depths, 0.6, 9.0), default 1.2.

Request (apply/remove): `{model_code, pid, targets:[{cabinet_pid, key, raw_code, front_index}] | front_codes:[…]}`;
front key = `CODE:<code>` | `PID:<pid>` | `IDX:<i>`. Response `{ok, note, data: cnc_front_payload}`.
Payload: `{pid, cabinet_name, cabinet_code, cabinets:[{pid,name,code,front_count,current}], project_cabinet_count,
project_front_count, fronts:[{id,key,front_index,code,raw_code,name,dims[3 sorted],model_code,cabinet_pid,
cabinet_name,cabinet_code,cabinet_position,current_cabinet}], adaptive_pitch, pitch_reference_width_mm,
pitch_reference_height_mm, models:[model + profile_passes, engine, geometry_source]}`.

### 2.5 Front Editor / Generator PRO (11167–11328)
Per-front override stored in `part_overrides_json[code]`:
`front_width_mm, front_height_mm` (> 0), `front_inset_mm` clamp 0..100, `front_anchor_x` ∈ left|center|right,
`front_anchor_z` ∈ bottom|center|top, `front_corners` (normalised by Part 1 `normalize_front_corner_config`),
`front_editor_version '5.6.40'`, `geometry_override true`, and manufacturing size `length = max(fw,fh)`,
`width = min(fw,fh)`. "Apply style to all" sets only inset + corners on every `Front`. Reset removes those keys
(and length/width if created by the editor). Each change → `rebuild_with_part_overrides` (→ L7463) then
`reapply_role_texture_materials`. Displayed width/height = override, else live bbox, else row.

### 2.6 GOLA drawer editor (11329–11520) and Standard drawer editor (11521–11632)
Fronts ordered top→bottom by bbox centre Z. Row: `{code, name, index, height_mm, type: drawer|door,
gola_above (GOLA only, default true), auto_height}`. Default type: saved → `front_function` attr → drawer if
cabinet text matches `\d+DR|DRAWER|SIRTAR` (GOLA) or name contains sirtar/drawer.

Settings defaults — GOLA: `upper_visible_gap_mm 30, central_visible_gap_mm 30, front_gap_mm 3, top_reveal_mm 2,
bottom_reveal_mm 2`. STANDARD: `front_gap_mm 3, top_reveal_mm 2, bottom_reveal_mm 5`.
Drawer box defaults (both): `preset_code` (from hardware config), `box_mode 'auto', drawer_side_height_mm 120,
side_thickness_mm 16, bottom_thickness_mm 16, nominal_depth_mm 0, width_deduction_mm 42, depth_deduction_mm 20,
front_inset_mm 35, bottom_offset_from_front_mm 22`. `drawer_catalog` = active `aux_data.drawers` + `metal_system` flag.

Apply validation: heights > 0 must be ≥ 10 mm; gaps ≥ 1; reveals ≥ 0; STANDARD max 12 rows, codes default
`AJSTD-FRONT-%02d`, at most one AUTO row (the lowest kept). The plan is computed by
`drawer_gola_layout_bundle` / `drawer_standard_layout_bundle` (→ L2987 / L2875); `plan.overflow` → error with
missing mm = |bottom_reveal − remaining_bottom_mm|. Normalised AUTO heights are written back. Hardware config
`drawer = {preset_code, target_code:'', quantity = #drawer rows, box_mode, bottom/side thickness, side height}`
or `{}` when no drawers. Persisted via `rebuild_with_definition_overrides` keys `drawer_gola_editor_json` /
`drawer_standard_editor_json` + `hardware_config_json`. Reset = set the json key to `''`.

### 2.7 Module editors (11633–11908)
`MODULE_KINDS = materials dimensions fronts edge handles legs hardware transform gola production accessories column`.
Payload = `quick_payload + {module: kind}` plus:
- production: `machine_profiles` (id/maker/family/models), `machine_material_db`;
- edge: `edge_parts` = nestable panels with thickness > 0 excluding Hardware/GolaProfile/GlassPane/GlassFrame (code, name, role, role_sq, L, W, T, qty, material, decor, normalised edge);
- hardware: `hardware_catalog {hinges, drawers, mechanisms}` (active), `hardware_current`, `hardware_targets` (Front/Drawer or name der/front/sirtar/drawer).
`applyModuleUpdate` fills missing width/height/depth from the current payload before `update_cabinet` (Part 1).
`applyModuleMachineMaterials` saves aliases for body/front/back (`<role>_machine_material`).
Edge drafts → `apply_part_edges_map` (Part 1).

### 2.8 Part quick editor (11909–11995)
Payload: `{pid, cabinet, part (BOM row), hinges, drawers, mechanisms, edge_presets: ['Pa kant','ABS 0.4 mm','ABS 0.8 mm',
'ABS 1 mm','ABS 2 mm','PVC','Melamine'], is_back, is_front}`.
- **LED groove** (11971): op `{type:'LED_GROOVE', name:'Kanal LED', width_mm (20), depth_mm (8), length_mm (row.length−40, ≤ length),
  offset_mm (20), face ('brenda'), note}` replaces any previous LED_GROOVE in `override.ops`.
- **Shrink back** (11984): role must be Back; new L = max(L − deduct_length, 10), W = max(W − deduct_width, 10),
  notes "Shpina e zvogëluar: -x / -y mm".

### 2.9 Open / close animation (11996–12355)
Dictionary `AJ_CABINET_OPEN_VISUAL` on each moving entity: `closed_transform`, `open_transform` (JSON 16-float arrays).
Cabinet flag `DICT.cabinet_open_visual`. Instance is made unique first.

Motion set (`cabinet_open_motions`): candidate fronts = root parts with role `Front`, `door_type == glass_frame`, or
`GlassPane` with `door_index`; sorted by X. Followers = parts whose `target_part == front.code` and role in
HardwareHandle, HardwareHinge, GlassFrameStile/Rail, GlassPane, GlassDoorVertical/Horizontal, DoorFrameStile/Rail
(drawers: HardwareHandle, HardwareDrawerRunner).

1. **AVENTOS** family = `aventos_family` attr, else from mechanism text: HF / HK / LIFT.
   - HF with ≥ 2 fronts (bi-fold): upper pivot = (cx, minY, maxZ); upper op = T(0,−35,+55) · R(X, −58°);
     lower front top-edge is translated to the transformed joint, then R(joint, X, −108°).
   - other lift: pivot (cx, minY, maxZ), R(X, −72°) then T(0, −45, +95).
2. **Drawers**: translate (0, −travel, 0) with
   `travel = min(max(n·0.78, 120), min(depth−40, 500))`, `n = preset.nominal_length_mm` or `min(depth·0.72, 450)`.
3. **Hinged doors**: side = front attr `opening_side` → hardware config `hinges[code].side` (fuzzy code match) →
   column family (lowest left, highest right) → two-door rule (left half opens left) → template
   `spec.front_layout.opening` (djatht/right) → left. Angle = preset `opening_angle_deg` clamp 70..125
   (default 100; glass frame 105). Axis on the hinge edge at mid-depth; sign keeps the leaf swinging outward (−Y);
   top/bottom = horizontal axis.
Animation: 16 frames every 25 ms, `ease = t²(3−2t)`, `Transformation.interpolate`. Re-entrancy guarded.

### 2.10 Selection observer (12356–12445)
`AJSelectionObserver` (all 4 callbacks) → `schedule_selection_sync` debounced 60 ms (ticket counter) →
`sync_selection_to_ui`: sends `window.AJ.selectFromSketchup({pid, part_code, part_role, part_name})`;
if a tagged part is selected → part quick editor after 120 ms; else if a cabinet instance is selected → quick editor.
Cabinet = first ComponentInstance in selection or in `model.active_path`.

### 2.11 Production BOM — `dynamic_parts_for(inst)` (12659–13004)
Resolution order (first match returns):
1. `UnderStairsStudioPro.enabled_definition?` → merge overlay on base rows;
2. `CustomCabinetPartEditorPro` overlay (adds user panels);
3. Wardrobe PRO live geometry (`wardrobe_authoritative_parts_for` 12599; persists `wardrobe_parts_json`, `wardrobe_parts_count`, `part_count`, `wardrobe_optimizer_live_sync`, `wardrobe_bom_mode = LIVE_GEOMETRY_AUTHORITATIVE`, `wardrobe_component_finder_bridge`, `wardrobe_bom_refresh_at`);
4. `DoorEditorPro` overlay (replaced fronts);
5. Corner editor under-stairs (`AJ_CORNER_EDITOR_PRO.under_stairs`) → generated rows only; 6. Corner editor overlay;
7. `source == 'component_finder'` → `component_finder_parts_for` (+ wardrobe generated rows);
8. cached `wardrobe_parts_json`;
9. **catalog** template: for each part `interpolated_part(p, dims, base_dims)` (→ L1778) gives [L,W,T];
10. **gola/other** template (`payload.p` compact parts `{c,n,r,s,m,notes}`): scale `sx = W/payload.w`, `sy = D/payload.dp`,
    `sz = H/payload.h`; `scaled = [s0·sy, s0·sx, s0·sz]` sorted desc → L, W, T.

Per-row rules:
- Material by role profile (`material_role_for` → L8449; `role_material_profile_for_definition`), fallback definition `material`/`decor`. Role-profile thickness overrides geometry thickness unless the part override has a thickness.
- Fixed technical rows: GlassPane → "Xham i tymosur" / "Smoked / Tinted Black", non-nestable; GlassFrameStile/Rail → "Profil alumini" / "E zezë mat".
- Catalog `nestable` = category not matching `hardware|mekaniz|profil|xham|glass`.
- **GOLA profiles**: only `*-WEB` parts become a row (one per extrusion), code without `-WEB`; length = max scaled dim
  (vertical: scale Z, horizontal: scale X); kind Upper/Central/Vertical from name; section from
  `GOLA_PROFILE_SYSTEMS[sys]` → `GOLA_TECH[section]` (width = section_depth/projection/overall_width, default 24.5;
  thickness = section_height/overall_depth/envelope); material "Aluminium GOLA", decor = profile_finish, non-nestable,
  `stock_lengths_mm`, `profile_type = "<Sipër|Qendror|Vertikal> / <manufacturer> <code>"`.
- **Vertical GOLA side recess**: if enabled & vertical orientation & appliance payload, the active SideLeft/SideRight
  depth is reduced by `gola_side_front_recess_mm` (default 18, ≤ depth−1), e.g. 560 − 18 = 542.
- GOLA-disabled fronts take adjusted width/height from `gola_disabled_front_layout`.
- Side panels of GOLA cabinets get `GOLA_NOTCH` ops from `gola_horizontal_notches` (→ L3111).
- `ops += hardware_ops_for_part(inst, row)` (→ L8192: hinge cups, System 32, runners etc.).
- Dynamic shelves (`shelf_override_active`): Shelf rows replaced by `AJ-SHELF-01..n` from `shelf_spec_json` / entity attrs `cut_length_mm, cut_width_mm, cut_thickness_mm, edge_json, material, decor`; grain "Sipas gjatësisë".
- Column adjustment `column_adjustment_json.top_fronts[{code,new_length}]` overrides front length.
- Visual signature per code from `part_visual_map` (sketchup_material / color / texture; prefix matching `code-…`).
- `edge_m = Σ(sides with edge ≠ none: top/bottom → L, left/right → W) · qty / 1000`.
- Albanian names via `PART_ROLE_SQ` / `part_name_sq` (generic names `P\d{3}-` replaced by "<role> i").

**Accessory rows** (`accessory_rows_for` 12508): legs `LEGS` (role HardwareFoot, qty = leg_count or 6 if W > 1000 else 4,
diameter `ACCESSORY_PRESETS.leg_diameter_mm`, non-nestable); plinth `PLINTH-FRONT` (if plinth_enabled and leg_h > 0;
L = cabinet W, W = plinth height, T = plinth thickness 18; non-nestable if material contains pvc/aluminium);
fillers `FILLER-L/R` (L = H + leg_h if to_floor, W = filler depth or D + 20, T = 18); `extra_accessories_json`
rows; `handle_rows_for` and `hardware_rows_for` (Part 1).

### 2.12 Material identity and requirements (13006–13141)
- `canonical_panel_material_name`: lower-case basename of sketchup_material (or material), strip `aj ` prefix and up to
  3 role prefixes / 4 role suffixes (body, side, bottom, shelf, back, front, drawer, sirtar…), so
  `AJ_Iverpllak_Bottom` and `AJ_Iverpllak_Shelf` merge.
- `panel_finish_identity`: `material:<base>|texture:<tex>` → `material:<base>|color:#RRGGBB` → `material:<base>|decor:<decor>` → `material:<base>` → `color:` → `decor:`.
- `physical_panel_group_key` = `["machine_real:<machine_material>", T.round(2)]` when production-real, else `[finish_identity, T.round(2)]`. Used by nesting groups, material report, BOM LayOut, offers.
- `production_requirements(rows, edge_summary)` → `{panels[{material,decor,sketchup_material,color,thickness_mm,pieces,net_area_m2}], abs, hardware[{role,code,name,material,quantity,linear_m}], gola[{code,name,finish,profile_type,quantity,linear_m}], totals{panel_pieces, panel_net_area_m2, abs_m, gola_m, legs, handles, hinges, drawer_systems, mechanisms}}`.

**`cut_list_data`** (13098): for each cabinet (position = index+1) `production_material_truth_rows(inst, dynamic_parts_for(inst))`
+ `hardware_rows_for(inst)`, each merged with `{position, cabinet, pid}`; then `cnc_merge_ops_into_rows!` if defined
(external CNC Machining Studio). Returns:
`{rows, totals{cabinets, lines, pieces, area_m2 (nestable), edge_m, gola_profile_m}, color_groups[{material,color,thickness,pieces,area_m2}],
edge_summary[{edge, material, thickness_mm, meters}], requirements}`. Edge meters per (code, edge material, edge thickness):
top/bottom count L, left/right count W, × qty / 1000.

### 2.13 GOLA linear optimisation (13142)
Group profiles by `[decor, profile_type, sorted stock_lengths]`; cuts = every piece length, sorted descending;
**first-fit decreasing**:
```ruby
needed = cut + (bar['cuts'].empty? ? 0.0 : kerf_mm)   # kerf default 3.0
# place in first bar with remaining >= needed, else open new bar:
stock = candidates.find { |len| len >= cut } || candidates.max || cut
# candidates default: vertical [2350, 2550]; others [2350, 3900]
waste_pct = remaining / stock_length * 100
```
CSV columns: Finish, Tipi profilit, Shufra, Gjatësia shufrës mm, Prerjet mm (`a + b + …`), Përdorur mm, Mbetje mm, Humbje %.

### 2.14 HTML reports (13188–14572)
All reports write UTF-8 HTML to `Sketchup.temp_dir/AJ_Cabinet_Reports/` and open it in the browser with
`window.print()`. `printable_html`: A4, header "AJ CABINET PRODUCTION SYSTEM", project name, date, client, project ID.

| Report | Method | Content / rules |
|---|---|---|
| Requirements | `print_requirements_report(nesting)` | totals; panels; ABS; hardware; GOLA; optional nesting stock (group, T, format, sheets, m² net/stock, yield, waste) |
| Requirements CSV | `export_requirements_csv` | columns `SEKSION, ROL/KATEGORI, KOD, EMRI/MATERIALI, DEKORI, TRASHESIA_MM, SASIA, NJESIA, VLERA`; sections PANELE, ABS, HARDWARE, GOLA, NESTING_STOCK |
| ABS | `print_abs_report` | edge_summary table |
| Assembly | `print_assembly_report` | steps (`assembly_steps_for`), connectors, hardware |
| Technical exploded | `print_technical_exploded_report` | per cabinet: PNG 1500×1100 of an exploded temporary copy (moved +1 000 000 mm, operation aborted afterwards, camera restored) or SVG fallback; parts table; hardware; assembly steps |
| Shop Drawing PRO A3/A4 | `print_technical_shop_drawing_report(instances, {format})` | one landscape sheet per cabinet: front view, side view, real isometric PNG, clean exploded SVG + legend (≤ 12 key parts), panel-by-panel cards (8–10 columns, Code128 barcode), two-column parts table, notes, title block |
| Packing | `print_packing_report` | see formulas §4 |
| Hardware | `print_hardware_report` | applied systems + global catalog with schematic SVG |
| Material | `print_material_report` | groups by physical key: swatch, substrate, decor, SU material, T, pieces, m² |
| CNC ops | `print_cnc_operations_report` | every row: cabinet, code, name, dims, edges, op types |
| Production | `print_production_report` | totals + colour groups |
| Summary cut list | `print_summary_cut_list_report` / CSV | merged identical parts |
| Cut list | `print_cut_list_report` | nestable non-GOLA rows; Rot. = JO if grain contains "locked" |
| Nesting PRO | `print_nesting_report(data)` | A4 landscape: KPI + optimizer page, parts pages (28 rows each), one page per sheet with scaled canvas (920 px wide, ≤ 520 px high), trim rectangle, pieces coloured by real material, ABS marks (edges rotated when `rot`), `R90`, `*` = manual grain override, cut-order table |

**Assembly steps** (`assembly_steps_for`): role groups in order — check all; Bottom+SideLeft+SideRight; Top+Stretcher;
Divider/ShelfFixed/ApplianceSupport*; Back; TechnicalLeg/Plinth; Shelf/ShelfMovable (4 supports per shelf);
Drawer/DrawerBox; Front/Glass; GolaProfile/Filler/EndPanel.
**Connector plan**: for roles Bottom, Top, Stretcher, Divider, ShelfFixed, ApplianceSupportBottom/Top:
`qty = 2 joints × max(2, ceil(max(L,W) / 250))`.

**Technical explosion offsets** (mm, applied to the temporary copy): SideLeft (0,−260,0); SideRight (0,260,0);
Bottom (0,0,−220); Top (0,0,260); Back (260,0,0); Front/Glass (−300,0,(n%5)·35); Shelf (40,0,((n%5)−2)·90);
Divider (0,((n%5)−2)·90,50); Stretcher (−80,0,((n%4)−1)·95); Drawer (−360,((n%3)−1)·70,((n%5)−2)·75);
Gola (−180,0,160); Plinth (−80,0,−300); HardwareFoot (0,((n%4)−2)·80,−300); Filler/EndPanel (0,±330,0);
Hardware (−420,((n%4)−2)·55,0); other (((n%3)−1)·70, ((n%5)−2)·50, ((n%7)−3)·35).

Shop drawing defaults: dims fallback 600 × 720 × 560; under-stairs info from `AJ_CORNER_EDITOR_PRO.settings_json`
(low_height default clamp(h·0.45 ≥ 450, ≤ h−150), slope angle = atan2(h−low, w), side from family suffix `-R`,
steps 2..10, doors 1..8); panel card SVG 118×94 scaled to max dim; polygon panels for `cut_angle_deg > 0.01` or
shape TRAPEZOID/SLOPED_STRIP. Page layout A3: margin 4 mm, sheet 289 mm high, rows `17 79 91 70 10 16 mm`;
A4: margin 3, height 204, rows `11 52 56 45 8 10 mm`, base font 5.3 pt (A3: 7 pt).

### 2.15 DXF writers
1. **Batch DXF** (`export_dxf_batch` 14259): one file per physical copy, name `%04d_<code>_%02d.dxf`, CRLF group
   codes: `SECTION/ENTITIES`, `LWPOLYLINE` layer `PANEL`, 4 vertices (0,0)(L,0)(L,W)(0,W), closed flag 70=1,
   `TEXT` layer `INFO` at (10,10) height 8 `"<code> <L>x<W>"`, `ENDSEC/EOF`. No HEADER.
2. **Machine DXF parts** (`write_machine_dxf_parts` 16873): same plus `HEADER $INSUNITS` (4 = mm, 1 = inch),
   label `"<code> <L>x<W> Q<n>"`, optional explode by quantity, inch scaling ÷ 25.4.
3. **Nesting layout DXF** (`export_nesting_dxf` 17291): LF line endings; HEADER empty; sheets laid out along X with
   250 mm gap; each sheet = 4 `LINE`s on layer `SHEET` + `TEXT` (h 24) `"<group> | Pllaka n | WxH | <stock source>"`
   at y = sheetH + 35; each part = 4 LINEs on `PART` + TEXT on `INFO`
   (`"<cut_order> <label> WxH"`, height clamp(h·0.08, 18, 38), at (x+8, y+max(h·0.45,18))); text ASCII-only;
   coordinates `%.3f`; default sheet 2800 × 2070.

### 2.16 Accessories (14574–14627)
Stored in `extra_accessories_json` and as geometry (role-tagged box via `add_poly_box`/`box_vertices_mm`, Part 1);
previous geometry of the same role is erased.

| Accessory | Code | Geometry (x=depth axis, y=width, z=height) | BOM | Nestable |
|---|---|---|---|---|
| Worktop | WORKTOP-1 | origin (−front_overhang, 0, H), size (D+overhang, W, T); T default 38, overhang 20, material Compact | L=W, W=D+overhang, edges None, notes "Banak mbi korpus" | no if quartz/granite/dekton |
| Backsplash | BACKSPLASH-1 | origin (D−T, 0, H), size (T, W, height); height 100, T 10 | L=W, W=height | no if quartz/granite/dekton/xham |
| Sink | SINK-1 | origin (max((D−sd)/2,20), max((W−sw)/2,20), H−bowl), size (sd, sw, bowl); 500×400×180, material SINK_INOX `#9BA4AC`, type "Mbi banak" | L=sw, W=sd, T=bowl | — |

### 2.17 Machine material DB & production-material truth (14629–14941)
File `MACHINE_MATERIAL_DB_FILE` (atomic write via `.tmp` + move). Material files importable per machine:
`.hhm .xml .csv .txt .dat`. Parsing: text decode (BOM, then UTF-8 → Windows-1252 → ISO-8859-1);
**HOLZ-HER `.hhm`** (or first line contains `HHOS VS`): names = quoted strings of the `OE` line; sheet L/W =
numbers 2 and 3 of the `M0 ` line; XML: attributes MatCode/Material/MaterialName/Decor/Name; text: `material|matcode|decor|board [:=] value`.
Chosen name = first matching `MDF|HDF|IVP|MEL|PLLAK|PANEL|16mm|18mm|19mm|22mm`, else first, else file stem; thickness
parsed from `(\d+[.,]?\d*)\s*mm`. Dedupe by name (case-insensitive) + format.

Alias key: `"<material>|<decor>|<thickness %.2f>"`; lookup falls back to `material|*|thickness`.
`auto_link_project_production_materials(profile, machine_id)` (default machine `holzher_cut85`) registers
aliases for roles body, front, back, plinth, filler, worktop and for every legacy material found in project parts.

**REAL mode** (`production_material_truth_rows`): when project production setting `mode == 'real'`, every nestable
panel (not Gola/Profil/Hardware/ApplianceVolume) is rewritten: `source_material/source_decor` preserved,
`material = machine_material = profile[role].material`, `production_material_real = true`, `production_machine_id`,
`production_material_role`, decor = machine record decor or '', thickness = role thickness, plus
`machine_material_format, machine_material_source_file, machine_sheet_length_mm, machine_sheet_width_mm,
machine_material_thickness_mm` if the machine DB has the record.

### 2.18 Machine Export Center (14943–17095)
33 profiles in `MACHINE_EXPORT_PROFILES` (L35; fields `id, maker, family, models, type, compat, bridge, note`):
generic_beam, generic_vertical, homag_cutrite, homag_s100/s200/s300/s400/s500, homag_holzma, biesse_bopti,
biesse_sk4/sk6/wn2/wn6, holzher_tectra/zentrex/sector/cut85, scm_maestro, scm_gabbiani_p/s/g2, giben_optisave,
schelling_hpo, sigma_wincut, format4_ardis, striebig, blue_elephant, nanxing, kdt, hold_china, radeka_unknown,
china_oem, custom. `compat` ∈ adaptive, ptx_verified, xml_bridge, csv_verified, template_native, csv_ptx_verified, vendor_bridge.

Export rows = cut list rows nestable, L>0, W>0, role not Gola/Profil/Hardware/Appliance, then machine aliases applied.
Sort modes: material (material, decor, T, −L, −W), width, length, cabinet, none.

**`generate_machine_export(req)`** — request:
`{machine_id, formats:[csv,ptx,ncr,xml,dxf,txt,json,print], sort, job_name, split_material, delimiter
(semicolon|comma|tab|pipe), units (mm|inch), decimal_comma, include_edges, include_grain, sheet_length,
sheet_width, kerf, trim, explode_qty, open_print}`. Output folder `AJ_SAW_<project>_<YYYYmmdd_HHMMSS>/`.
Priority: (1) universal template package exists (non-CUT85) → only template-generated files;
(2) holzher_cut85 → 3-file package (requires HHA or NCR template); (3) per format:
- `CUTLIST[_<mat>].csv` — columns `POSITION, CABINET, BARCODE_PREFIX, PART_CODE, PART_NAME, MATERIAL, DECOR, LENGTH, WIDTH, THICKNESS, QTY [, GRAIN, ROTATE_ALLOWED] [, EDGE_TOP, EDGE_BOTTOM, EDGE_LEFT, EDGE_RIGHT, EDGE_MATERIAL, EDGE_THICKNESS], SHEET_LENGTH, SHEET_WIDTH, KERF, TRIM, UNITS, MACHINE_PROFILE`; numbers 2 decimals, optional comma; ROTATE_ALLOWED = NO if grain contains "locked"; CRLF.
- `HOMAG_CUTRITE_PARTS_BOARDS.ptx` + README (homag_* or generic_beam only).
- learned `.ncr` + `README_NCR_TEMPLATE.txt`.
- `BIESSE_OSI_CUTLIST[_<mat>].xml` (or learned XML) + `README_BIESSE_OSI_XML.txt` (biesse_* only).
- `DXF_PARTS/`, `SAW_OPERATOR_LIST.txt`, `MACHINE_JOB.json` (`format: AJ_MACHINE_JOB_V1, plugin_version, generated_at, machine, options, project, parts`), `SAW_CUT_LIST_PRINT.html`.
- Always: `MATERIALS_BOARDS.csv` (`MATERIAL, DECOR, THICKNESS, SHEET_LENGTH, SHEET_WIDTH, KERF, TRIM, PIECES, NET_AREA_M2`),
  `BARCODE_MAP.csv` (one row per physical copy: `BARCODE_ID, BARCODE_PREFIX, POSITION, CABINET, PART_CODE, PART_NAME, COPY, QTY, MATERIAL, DECOR, LENGTH_MM, WIDTH_MM, THICKNESS_MM`; always `;`), `README_MACHINE_MAPPING.txt`.

**Default converters** (`machine_converter_default`, used by `mx_convert` → single file):

| Profile prefix | converter id | ext | columns (header → key) |
|---|---|---|---|
| (default) | generic_csv | .csv `;` | PART_CODE code, PART_NAME name, LENGTH, WIDTH, THICKNESS, QTY, MATERIAL, DECOR, GRAIN, ROTATE_ALLOWED |
| homag_ | homag_cutrite_ptx | .ptx | (PTX writer) |
| scm_ | scm_maestro_csv | .csv | PART_CODE, LENGTH, WIDTH, QTY, MATERIAL, THICKNESS, GRAIN, PART_NAME |
| biesse_ | biesse_osi_cutlist_xml | .xml | PartNo, IDesc, L, W, Thickness, Q, MatCode, Grain, MatEdgeUp/Lo/L/R |
| holzher_cut85 | holzher_cut85_package | .ncr | package (error, hha, ncr), ncr_scale 10 |
| holzher_ | holzher_opti_csv | .csv | ARTICLE, DESCRIPTION, LENGTH, WIDTH, QTY, MATERIAL, THICKNESS, GRAIN |
| format4_ | felder_ardis_csv | .csv | generic columns |

Learned converter JSON (in `Machine_Converters/<id>.json`) overrides defaults (Biesse only if XML).

**Cut Rite PTX** (`write_cutrite_ptx` 16664): CSV `,`, CRLF, records:
```
HEADER,1.06,<title≤25>,0,0,1                      (units 0 = mm)
JOBS,1,<job code>,<desc>,<dd/mm/yyyy>,<dd/mm/yyyy>,<customer>,0,,,0,0.0
PARTS_REQ,1,<i>,<code>,<mat_index>,<L %.1f>,<W %.1f>,<qty>,0,0,<grain>,<qty>,0,0,0
BOARDS,1,<i>,<board_code>,<mat_index>,<sheetL>,<sheetW>,99999,0,0.0,0,AJ CABINET,,<grain>,0,,
MATERIALS,1,<i>,<mcode>,<desc>,<T>,1,<kerf>,<kerf>,<trim>,0.0,<trim>,0.0,0.0,<trim>,0.0,4,1,1,0,,<grain>,,0.0
```
Grain: 2 = width/cross/gjer, 1 = lock/length/fiber/grain, else 0. Codes ASCII-folded, upper case, `[A-Z0-9_\-.]`, ≤ 50;
material code = `<mat>_<decor>_T<t>` (≤ 44) + `_%02d`. Limits: dims 0..9999.9, qty ≤ 99999.

**Biesse OSI XML** (16557): `<BiesseCutList Version='3.0' Interface='OSI' Mode='CUTLIST' Units='mm'>` with `Project`,
`Parameters Kerf Trim`, `Boards/Board id Code L W Thickness MatNo MatCode MatDesc` (sheet default 2800 × 2070),
`Pieces/Piece N id PartNo IDesc L W Thickness Q MinQ MatNo MatCode MatDesc Grain CabCode Desc1 Desc2 DrillCode
EdgingCode MatEdge* TypEdge*`. Grain 2 width / 1 length|locked / 0. EdgingCode = concat of `1` top, `2` bottom,
`3` left, `4` right when edged. Explicitly not an executable PROGRAM XML (vendor `Chk` not fabricated).

**HOLZ-HER CUT 85 package** = `<job>.HHA` + `<material>.ncr` + `Error.txt` (byte copy of template or UTF-8 BOM only).
- **HHA strict replay** (15860): template must start `"HHOS VS…" n`; keep BOM/EOL; lines before first E-record,
  E-records regenerated, setup (`SO…`) preserved, `M"…"` material lines cloned per distinct material (only if template has them).
  E-record template selected by edge mask `v h l r` (token `k"…"` non-empty) = row mask (top,bottom,left,right) or
  nearest Hamming match. Token replacements (0-based): `2` code (quoted), `5` material (quoted), `6` qty,
  `7`/`10` length, `8`/`11` width (number formatted like the sample: same decimal separator & precision),
  `41` job name, `23` qty only if sample token 23 == token 6; id renumbered `E<i>`. Validation: E count = rows,
  same token counts, sequential ids, header unchanged.
- **NCR** (16047): format detect = first line `V100 `, has `M1 `, `I<n> `, `E`. Scale native units: 10 if sheet L ≥ 10000
  (0.1 mm), else 1. Header: `V100` date `o"dd-mm-YYYY"`, `SA"<job ≤80>"`, `M1` L/B = sheet size × scale.
  Each row: cycle sample I prototypes, `I<seq>`, `Z"<seq>"`, `X<seq>`, qty into `s`, `o`, `C` (and `S` 5-digit if learned dynamic),
  `L`/`H` = length·scale, `B`/`W` = width·scale. A0/K0 optimised layout blocks are replayed only if part count,
  L, W, qty are identical to the sample; otherwise error (HHOS must optimise). Footer `e`/`E`. CRLF, optional BOM.
- Minimal ZIP reader (Store + Deflate via `Zlib::Inflate(-MAX_WBITS)`; encrypted entries rejected).

**Universal template packages** (`Machine_Converters/Template_Packages/<machine>/manifest.json`): any file/ZIP stored
byte-for-byte with SHA-256; `machine_template_analyze_bytes` fingerprints (BOM, EOL, format HOLZHER_HHA /
HOLZHER_NCR / XML / DELIMITED_TEXT / TEXT / BINARY, record counts, mapped fields). Learning across ≥ 2 samples
classifies line numbers STATIC vs VARIABLE; flags `Chk/checksum` (XML) and A0/K0 layout as "calculated".
Status: UNVERIFIED → TEMPLATE_MATCHED (1 recognised) → STRUCTURE_VERIFIED (≥ 2) → MACHINE_TESTED (manual).
Package generation emits only files that can be generated (HHA, learned NCR/XML/CSV); static/binary templates are never copied.

**Learn from sample** (16428): CSV/TXT/TSV → delimiter = most frequent of tab/`;`/`,`/`|`; headers mapped by
`machine_header_key` (multilingual alias table: EN/SQ/DE/FR/IT, e.g. `gjatesia`, `laenge`, `lunghezza` → length);
must map length and width; unmapped columns with a single constant value in sample rows → `constants`.
XML → choose repeated record element by score (`keys·20 + siblings·8 (+60 if >1) + 140 piece|part|panel|item|article
+ 45 cut + 55 parent worklist|job|parts|pieces|cutlist − 45 board|sheet|stock|rawpanel + 30 if key fields`),
writer clones the first record per row and updates context (board) mappings from the first row.

### 2.19 Core exports, project file, offers (17096–17409)
See schemas §3. `import_project_json` requires `format` starting `AJ_CABINET_`; rebuilds each cabinet from the
template (`build_gola_definition` for source gola, else `build_parametric_definition`, Part 1) with the stored
attribute hash and 16-float transformation; restores `project_json` and `offers_json` model attributes.
**Note:** part overrides / role materials are passed as the options hash `c`; whether the builders consume every key
is defined in Part 1.

Offer bundle (`offer_project_bundle`): items `{kind, code, name, qty, unit, price: 0}` — cabinet (1 copë),
material (m² per physical group), edge (m), gola (m by profile_type+decor), hardware (copë/set by code+name),
plinth (m), filler (m²).

Offer print math:
```
subtotal = Σ qty·price ; discount = subtotal·discount%/100
base = subtotal − discount + transport + installation ; vat = base·vat%/100 ; total = base + vat   (currency €)
```
Offer id `OFF-<10 hex>`, number `OF-%04d` (count+1), `updated_at 'YYYY-mm-dd HH:MM'`.

### 2.20 LayOut Production Set (17423–17809)
Requires SketchUp Pro LayOut API. Files in chosen folder: `AJ_Production_Set_<projectId>_<stamp>.{skp,layout,pdf}`.
The SKP is a copy (`save_copy`; unsaved models are saved first). Page sizes (inches): A4 8.2677×11.6929, A3 11.6929×16.5354,
A2 16.5354×23.3858, A1 23.3858×33.1102; default A3 landscape; margins 0.35 in. Pages: cover (ISO viewport + totals),
technical views (front/right/top/iso), cabinet index (≤ 34), cut list (28 rows/page), BOM (≤ 35), ABS (≤ 38),
hardware (≤ 35), production/assembly/packing text. Doc attributes `AJ_CABINET.project_id/version/source_save_mode`.
Last set remembered in model attrs and `Sketchup.write_default('AJ_CABINET_LAYOUT', last_layout_set|pdf|skp|folder)`.

### 2.21 Licensing / settings
No license check exists in this range. Settings persistence found here: HtmlDialog `preferences_key`s (window geometry),
`Sketchup.write_default('AJ_CABINET_LAYOUT', …)`, and the JSON files under `USER_DATA_DIR` (§3.1).

---

## 3. Data schemas

### 3.1 Files on disk (`USER_DATA_DIR = %LOCALAPPDATA%|%APPDATA%|~ / AJ_Cabinet_Production_System`)

| File | Shape |
|---|---|
| `materialet_perdoruesit.json` | `[ {id, name, folder, manufacturer, code, path, created_at} ]` (url/thumbnail/preview_path stripped on save) |
| `material_library_folders.json` | `{folders:[{path, name}], updated_at}` |
| `Materialet_Perdoruesit/<folder>/<id>.<ext>` | copied texture images |
| `machine_materials.json` | `{machines:{<machine_id>:{materials:[{id, name, machine_id, maker, family, source_file, format, extension, encoding, bom, sheet_length_mm, sheet_width_mm, thickness_mm, sha256, imported_at}], aliases:{"mat|decor|T.TT":{machine_material, material, decor, thickness, role?, auto?, updated_at}}}}}` |
| `Machine_Converters/<id>.json` | learned converter: CSV `{id,label,filename,extension,delimiter,encoding,workflow,headers[],mapping{header:key|null},constants{},status,source_sample,learned_at}`; NCR `{template_type:'ncr', template_path, ncr_scale, sheet_length_native, sheet_width_native, i_prototype, upper_s_dynamic, sample_parts[], header_lines, has_layout, layout_lines, footer_lines, bom, …}`; XML `{template_type:'xml', template_path, xml_parent_path, xml_record_tag, xml_mappings[{kind:attr|text, path, name, key}], xml_context_mappings, repeat_count}`; CUT85 package fields `package_type, package_files, package_present, package_complete, last_ncr_status, last_package_generated` |
| `Machine_Converters/holzher_cut85_package/manifest.json` | `{files:{error|hha|ncr:{name,path,size,saved_at,analysis}}, learning, validation_status, …}` |
| `Machine_Converters/Template_Packages/<id>/manifest.json` | `{machine_id, files:[{name, relative_name, path, extension, size, source, saved_at, analysis, original_sha256, original_size, read_only_original}], learning{groups[{signature,format,samples,files,static[],variable[],calculated[],unknown[]}],sample_count,recognized_count}, validation_status, template_version, originals_read_only, last_tested_at, updated_at}` |
| `LayOut_Production_Sets/` | default LayOut output root |

### 3.2 SketchUp attribute dictionaries used in this range

| Dictionary | Owner | Keys |
|---|---|---|
| `AJ_CABINET_SYSTEM` (DICT) | cabinet definition | code, name, source (catalog/gola/component_finder), category, cabinet_type, system, series, width_mm, height_mm, depth_mm, material, decor, panel_thickness_mm, back_*, door_*, column_*, gola_* (incl. gola_placement, gola_upper_gap_mm, gola_central_gap_mm, gola_vertical_spacer_mm, gola_profile_system), profile_finish(_code), handle_*, plinth_*, leg_height_mm, leg_count, filler_*, *_visual_material, part_overrides_json, role_materials_json, role_texture_materials_json, hardware_config_json, extra_accessories_json, drawer_gola_editor_json, drawer_standard_editor_json, shelf_override_active, shelf_count, shelf_spec_json, column_adjustment_json, cabinet_open_visual, cnc_front_last_model, aventos_family, wardrobe_pro_component, wardrobe_parts_json, wardrobe_parts_count, part_count, wardrobe_optimizer_live_sync, wardrobe_bom_mode, wardrobe_component_finder_bridge, wardrobe_bom_refresh_at, under_stairs |
| `AJ_CABINET_PART` (PART_DICT) | part group/component | code, name, role, smart_role, material, decor, door_type, door_index, front_function, opening_side, opening_mode (BI_FOLD_LINKED), opening_system, target_part, cut_length_mm, cut_width_mm, cut_thickness_mm, edge_json, cnc_* (§2.4), cnc_backup_definition; backup definition: cnc_backup_source |
| `AJ_CABINET_PROJECT` (MODEL_DICT) | model | project_json, offers_json, last_layout_set, last_layout_pdf, last_layout_skp |
| `AJ_CABINET_OPEN_VISUAL` | moving parts | closed_transform, open_transform |
| `AJ_WARDROBE_DESIGNER_PRO` | definition (read) | wardrobe_editor_enabled |
| `AJ_CORNER_EDITOR_PRO` | definition (read) | under_stairs, settings_json (low_height, family, step_count, door_count), slope_angle_deg |
| `AJ_CABINET` | LayOut document | project_id, version, source_save_mode |

### 3.3 Part override (`part_overrides_json[code]`) keys written here
`visual_material, visual_color, front_width_mm, front_height_mm, front_inset_mm, front_anchor_x, front_anchor_z,
front_corners, front_editor_version, geometry_override, length, width, thickness, ops[] (e.g. LED_GROOVE)`.

### 3.4 `role_texture_materials_json`
`{ <role>: {id | path, visual_material, name, orientation: horizontal|vertical, mode: stretch|real, scale} }`.

### 3.5 BOM row (output of `dynamic_parts_for` / `cut_list_data.rows`)
```
code, name, role, role_sq, length, width, thickness (mm; length ≥ width), quantity, material, decor,
grain ('', 'length', 'locked…', 'Sipas gjatësisë'), edge{top,bottom,left,right,material,thickness_mm},
category, notes, ops[], nestable, sketchup_material, sketchup_color '#RRGGBB', sketchup_texture,
edge_m, overridden, [profile_type, stock_lengths_mm (GOLA)], [cut_angle_deg, cut_angle_edge, shape, slope_side],
[source_material, source_decor, machine_material, production_material_real, production_machine_id,
 production_material_role, machine_*], + position, cabinet, pid (cut list only)
```

### 3.6 Cut List CSV (`AJ_Cabinet_Cut_List.csv`, `,` separator, header row)
`Poz, Korpusi, BarkodPrefix, Kodi, Pjesa, Roli, Gjatësia, Gjerësia, Trashësia, Sasia, Materiali, Dekori,
MaterialiSketchUp, NgjyraSketchUp, KantSipër, KantPoshtë, KantMajtas, KantDjathtas, MaterialKanti, TrashësiKanti,
MetraKant, Fibra, Ndryshuar` (all rows incl. hardware; BarkodPrefix = `panel_barcode_id(row)` → L8639).

### 3.7 BOM CSV (`AJ_Cabinet_BOM.csv`)
Group key `[PANEL|PROFILE, material, decor, sketchup_material, sketchup_color, thickness]`; columns
`Tipi, Materiali, Dekori, SketchUp Material, SketchUp Color, Trashësia mm, Pjesë, Sipërfaqe m2, Gjatësi profili m, Kantim m`
(PROFILE: length_m = Σ L·qty/1000; PANEL: area = Σ L·W·qty/1e6, edge_m sum). Hardware rows fall into PANEL groups (as coded).

### 3.8 Summary cut list CSV
Merge key: `L, W, T (round 2), material, decor, sketchup_material, sketchup_color, grain (lower), edge T/B/L/R,
edge material, edge thickness, ops signature (sorted "k=v;…" joined by |)`. Excludes non-nestable and Gola/Profil/
"aluminium gola". Columns: `#, Gjatësia mm, Gjerësia mm, Trashësia mm, Sasia, Pjesa / Rolet, Materiali, Dekori,
Materiali SketchUp, Fibra, Kant Sipër, Kant Poshtë, Kant Majtas, Kant Djathtas, Pozicionet, Kodet`.
Name: SideLeft+SideRight → "Anësore majtas / djathtas"; ≤ 3 names joined " / "; else first 3 + "+n tjera".
Sort: material, decor, T, −L, −W.

### 3.9 Nesting result (input from JS) and Nesting CSV
```
data = { placements:[{project_id, cabinet, pid, group, sheet, cut_order, label, copy, x, y, w, h, rot(bool),
          rotation_deg, grain_override, mat, decor, suMat, color, thickness, edge, role, algorithm, strategy,
          order, sheetW, sheetH, stock_source|stockSource, kerf, trim_left, trim_right, trim_top, trim_bottom,
          optimization_level, objective, preferred_direction}],
         stock:[{group, thickness_mm, sheet_w_mm, sheet_h_mm, sheets, net_area_m2, stock_area_m2, yield_pct, waste_pct, cut_length_m}],
         totals:{sheets, pieces, used_area_m2, stock_area_m2, yield_pct, waste_pct, cut_length_m},
         optimization:{level, objective, preferred, strip_mode, candidates, use_offcuts, manual_grain_override_count},
         trim:{left,right,top,bottom}, kerf, settings:{sheetW, sheetH} }
```
Nesting CSV columns: `Project ID, Cabinet / Poz., Cabinet PID, Grupi, Pllaka, Rendi prerjes, Pjesa, Kopja, X mm, Y mm,
Gjatësi mm, Gjerësi mm, Rrotulluar (PO/JO), Rotacion deg, Override manual fibre, Material, Dekor, SketchUp material,
Ngjyra, Trashësi, Edge Top, Edge Bottom, Edge Left, Edge Right, Algoritmi, Strategjia, Renditja, Pllaka G mm,
Pllaka Gj mm, Burimi stokut, Kerf mm, Trim majtas, Trim djathtas, Trim lart, Trim poshtë, Niveli optimizimit,
Objektivi, Drejtimi preferuar`. Rotated edge mapping in reports: `{top: left, right: top, bottom: right, left: bottom}`.

### 3.10 CNC JSON V2 (`AJ_Cabinet_CNC.json`)
```json
{"format":"AJ_CABINET_CNC_V2","generated_at":"…","parts":[
 {"position":1,"cabinet":"…","barcode_prefix":"…","piece_barcodes":["…/1","…"],"part_code":"…",
  "dimensions_mm":[L,W,T],"material":"…","decor":"…","sketchup_material":"…","sketchup_color":"#…",
  "edge":{…},"grain":"…","operations":[…ops…]}]}
```
`piece_barcodes` = `panel_barcode_id(row, copy)` for copy 1..qty. `operations` are the row `ops` (hardware ops from
Part 1, GOLA_NOTCH, LED_GROOVE, external CNC studio ops).

### 3.11 Project file V5 (`AJ_Cabinet_Project.json`)
```
{format:'AJ_CABINET_SKETCHUP_PROJECT_V5', plugin_version, project:<project_data>,
 cabinets:[{code, source, width, height, depth, material, decor, system, series,
   handle_enabled, handle_model_code, handle_finish_code, handle_position, handle_side, handle_offset_mm,
   handle_top_offset_mm, handle_side_offset_mm, profile_finish, profile_finish_code, gola_orientation,
   gola_placement, gola_profile_system, gola_upper_gap_mm, gola_central_gap_mm, gola_vertical_spacer_mm,
   gola_side, gola_enabled, gola_front_extension_mm, gola_vertical_side_recess_enabled, gola_side_front_recess_mm,
   gola_vertical_profile_inset_mm, gola_vertical_profile_width_mm, gola_vertical_lateral_inset_mm,
   gola_vertical_front_auto_width, gola_vertical_front_left_reveal_mm, gola_vertical_front_right_reveal_mm,
   gola_vertical_front_manual_width_mm, gola_visual_material, plinth_visual_material, filler_visual_material,
   role_texture_materials_json, hardware_config_json, leg_height_mm, leg_count, plinth_enabled, plinth_height_mm,
   plinth_setback_mm, plinth_material, filler_side, filler_thickness_mm, filler_depth_mm, filler_to_floor,
   filler_material, filler_decor, part_overrides_json, role_materials_json, transformation:[16 floats]}],
 offers:[…]}
```
Not exported: drawer editor JSON, shelf overrides, column adjustment, extra accessories, CNC front models, wardrobe data.

### 3.12 Offer
`{id, number, client, notes, items:[{kind, code, name, qty, unit, price, color?}], discount %, transport, installation, vat %, updated_at}`.

### 3.13 Machine export request / result
Request: §2.18. Result `{ok, message, folder|path, generated[], machine, converter?, exact_mapping?, status?, cancelled?}`.

---

## 4. Constants and formulas (mm)

| Item | Value / formula |
|---|---|
| CNC reference door | 595 × 716 |
| CNC scale | `clamp(min(w,h)/500, 0.24, 1.55)`; profile scale `clamp(scale, 0.55, 1.15)` |
| CNC depth limits | shallow ≤ clamp(T·0.28, 0.8, 4.0); pocket ≤ clamp(T·0.48, 1.0, 9.0); groove depth attr clamp 0.6..9.0 |
| CNC pocket border | ≥ 18, ≤ 0.34·min side; rise ≥ 20, ≤ 0.30·field height |
| CNC repeat count | 1..120; pitch = (ref_span − 2·inset)/(n+1) |
| Hinge opening angle | preset, clamp 70..125, default 100 (glass frame 105) |
| Drawer animation travel | `min(max(n·0.78,120), min(D−40,500))`, n default `min(D·0.72,450)` |
| AVENTOS HF | upper −58° + (0,−35,+55); lower −108° about joint |
| AVENTOS lift | −72°, out 45, rise 95 |
| Animation | 16 frames × 25 ms, smoothstep |
| Legs count default | 6 if W > 1000 else 4 |
| Filler | depth default D + 20; height H (+ leg_h if to floor); T 18 |
| Plinth | T 18, setback 60, height default = leg height |
| Vertical GOLA side recess | 18 (default) subtracted from side depth |
| GOLA bars | kerf 3.0; stock default vertical 2350/2550, others 2350/3900 |
| Edge metres | top/bottom → L, left/right → W; × qty / 1000 |
| Panel area | L·W·qty / 1 000 000 |
| Connectors | 2 · max(2, ceil(max(L,W)/250)) for Bottom/Top/Stretcher/Divider/ShelfFixed/ApplianceSupport* |
| Packing weight | `L·W·T/1e9 · density · qty`; density mdf 750, hdf 850, plywood/kompens 650, xham/glass 2500, alumin 2700, default 680 kg/m³ |
| Package size | outer L = max_long + 40; W = max_short + 40; H = Σ(T·qty) + 20 + (Σqty − 1)·2 |
| Gross weight | net·1.06 + 0.4 kg |
| Package id | `PKG-<projectId>-P<pos>-<n>`; categories Fronte, Shpina, Xham, Profile, Pajisje, Trupi |
| Worktop | T 38, front overhang 20 |
| Backsplash | H 100, T 10 |
| Sink | 500 × 400, bowl 180, min side clearance 20 |
| LED groove | width 20, depth 8, length L−40, offset 20 |
| Back shrink | min 10 |
| Drawer box defaults | side H 120, side T 16, bottom T 16, width deduction 42, depth deduction 20, front inset 35, bottom offset 22 |
| GOLA drawer editor | upper/central visible gap 30, front gap 3, reveals 2/2 (standard bottom 5) |
| Front editor inset | 0..100 |
| Biesse / nesting default sheet | 2800 × 2070 |
| NCR scale | 10 (0.1 mm) when sample sheet L ≥ 10000 else 1 |
| Inch export | ÷ 25.4; DXF $INSUNITS 4 = mm, 1 = inch |
| Preview cache | ≤ 24 MB per image, ≤ 96 cached, ≤ 32 per request |
| Exploded capture | 1500 × 1100 PNG; temporary copy shifted +1 000 000 mm |

---

## 5. Port notes (checklist)

- [ ] CAB2-001 Port the nesting engine from `ui/index.html` JS (not main.rb); keep the result schema of §3.9 so reports/exports work unchanged.
- [ ] CAB2-002 Implement `dynamic_parts_for` as a pipeline of "authoritative overlays" (under-stairs, custom parts, wardrobe, door editor, corner) over a base template BOM.
- [ ] CAB2-003 Keep BOM rows normalised: length ≥ width ≥ thickness for generic templates; catalog templates use `interpolated_part`.
- [ ] CAB2-004 Only `*-WEB` GOLA parts produce BOM rows; lips/web solids are visual only.
- [ ] CAB2-005 Apply the 18 mm vertical-GOLA side recess to SideLeft/SideRight production depth before overrides.
- [ ] CAB2-006 Implement `physical_panel_group_key` (canonical material name stripping role prefixes/suffixes + texture/colour/decor + thickness) — it drives nesting groups, BOM, offers.
- [ ] CAB2-007 REAL production-material mode must rewrite material/thickness from the project role profile and the machine DB before any export.
- [ ] CAB2-008 Machine material aliases keyed `material|decor|T.TT` with fallback ignoring decor.
- [ ] CAB2-009 `cut_list_data` appends `hardware_rows_for` rows and merges external CNC ops; positions are 1-based cabinet order.
- [ ] CAB2-010 Edge metres: top/bottom use length, left/right use width.
- [ ] CAB2-011 GOLA bar optimisation = first-fit decreasing with kerf added only between cuts.
- [ ] CAB2-012 Cut List CSV, BOM CSV, Summary CSV, Requirements CSV, Nesting CSV column orders exactly as §3.
- [ ] CAB2-013 CNC JSON V2: per-copy barcodes via `panel_barcode_id(row, copy)` (Part 1 algorithm).
- [ ] CAB2-014 DXF writers: three variants (panel batch, machine parts with $INSUNITS, nesting layout with SHEET/PART/INFO layers, 250 mm sheet gap).
- [ ] CAB2-015 CNC Front Generator: store the 201-model catalogue as data (extract L9951 JSON verbatim).
- [ ] CAB2-016 CNC: implement face detection (frontmost broad face, coplanar patch, Z-aligned height axis) or, in a web app, use the known front rectangle directly.
- [ ] CAB2-017 CNC: implement scale/clamp rules, adaptive pitch (595×716 reference), pocket shapes (33-sample arches) and per-segment strip grooves.
- [ ] CAB2-018 CNC: generation must be atomic — any failed pass restores the original front.
- [ ] CAB2-019 CNC: keep an original-geometry backup per front so re-apply/remove is lossless.
- [ ] CAB2-020 CNC groove material = the door's visible face material (no shadow material).
- [ ] CAB2-021 Front editor overrides also set manufacturing length/width = sorted(front W,H).
- [ ] CAB2-022 Drawer editors: validate heights ≥ 10, gaps ≥ 1, one AUTO row max (standard), overflow error; write drawer hardware quantity = number of drawer rows.
- [ ] CAB2-023 Open/close: store closed/open transforms per moving part; priority AVENTOS → drawers → hinged doors; followers via `target_part`.
- [ ] CAB2-024 Hinge side resolution order: part attr → hardware config (fuzzy code) → column family → two-door split → template opening → left.
- [ ] CAB2-025 Selection sync debounced 60 ms; auto-open part quick editor (part selected) or cabinet quick editor.
- [ ] CAB2-026 Material library: merge 5 sources, dedupe by file path, ids by prefix; defaults/folder "Ngjyrat bazë" undeletable.
- [ ] CAB2-027 Texture apply options orientation (horizontal/vertical), mode (stretch/real), scale; persist per role in `role_texture_materials_json`.
- [ ] CAB2-028 `profile_finish_code`/`handle_finish_code == FRONT` means GOLA/handles follow the front material.
- [ ] CAB2-029 Accessories (worktop/backsplash/sink) are both geometry and BOM rows in `extra_accessories_json`; stone/glass materials are non-nestable.
- [ ] CAB2-030 Packing report formulas (density table, +40/+20/2 mm, 6 % + 0.4 kg) as §4.
- [ ] CAB2-031 Assembly steps by role groups and connector rule `2·max(2,ceil(L/250))`.
- [ ] CAB2-032 Shop Drawing: one A3/A4 landscape sheet per cabinet with fixed grid rows; panel cards with Code128 barcode and polygon panels for cut angles.
- [ ] CAB2-033 Technical exploded view: role-based offsets of §2.14 (useful for a web 3D exploded view too).
- [ ] CAB2-034 Machine profiles list (33) + compat classes; generic CSV always available.
- [ ] CAB2-035 Cut Rite PTX writer exactly as §2.18 (HEADER 1.06, JOBS, PARTS_REQ, BOARDS, MATERIALS 23 fields, CRLF).
- [ ] CAB2-036 Biesse OSI CutList XML bridge; never fabricate PROGRAM XML `Chk`.
- [ ] CAB2-037 HOLZ-HER HHA strict template replay (token indices 2,5,6,7,8,10,11,23,41; edge-mask template choice; validation).
- [ ] CAB2-038 NCR replay with native scale; refuse A0/K0 layout reuse for a different cut list.
- [ ] CAB2-039 CUT 85 package = HHA + NCR + Error.txt (BOM-only fallback).
- [ ] CAB2-040 Template packages: store originals byte-for-byte with SHA-256; never copy unverifiable static files to output.
- [ ] CAB2-041 Learn-from-sample header mapping with multilingual alias table; constant columns replayed.
- [ ] CAB2-042 XML sample learning: repeated-record scoring heuristic; clone first record per part.
- [ ] CAB2-043 Machine package always includes MATERIALS_BOARDS.csv, BARCODE_MAP.csv (one line per copy) and README.
- [ ] CAB2-044 Project file V5 schema (§3.11); import requires `format` prefix `AJ_CABINET_`; note missing keys (drawer editors, shelves, accessories, CNC) if full fidelity is needed.
- [ ] CAB2-045 Offers stored with the project; totals: discount → +transport +installation → VAT.
- [ ] CAB2-046 LayOut production set → in a port, replace with PDF generation (cover, views, index, cut list 28/page, BOM, ABS, hardware, production page).
- [ ] CAB2-047 Persist user data in `%LOCALAPPDATA%\AJ_Cabinet_Production_System` equivalents (§3.1); atomic writes for machine DB.
- [ ] CAB2-048 No licensing logic in this half — nothing to port here.
- [ ] CAB2-049 All UI strings are Albanian; keep them as resource strings (e.g. role names in `PART_ROLE_SQ`).
- [ ] CAB2-050 Reports are HTML + `window.print()`; reproduce as HTML/PDF templates with the same sections.
