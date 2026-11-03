# AJ Cabinet Engine — Part 1 (main.rb lines 1–8940)

> Internal reverse-engineering reference for re-implementing the **AJ Cabinet Production System** (SketchUp extension, `EXTENSION_VERSION = '5.6.106'`) as a web app and a Windows app.
>
> **Source:** `aj-archive/source/modules/armendi_cabinet_studio_pro/aj_cabinet/main.rb` (17 881 lines in total).
> **Scope of this document:** lines **1–8940**, the first half. Part 2 covers lines 8941–17881: cut-list building, nesting, CSV/DXF/PTX exports, reports, offers, the material library internals and the editors' HTML dialogs.
> Where a symbol used here is defined in Part 2, it is marked **(P2)**.
> Some behaviour comes from the data files and not from Ruby code. Those statements are marked **[data]**.

---

## 0. Conventions and global facts

| Item | Value |
|---|---|
| Ruby module | `AJCabinetProductionSystem` (`extend self` — every method is module-level) |
| Units | All engine values are **millimetres**. SketchUp internal inches are converted with `.mm` / `.to_mm`. |
| **Canonical axes** (since v1.9.2/1.9.3) | **X = width** (0 = outer face of the left side, W = outer face of the right side). **Y = depth** (0 = carcass front plane, +Y goes toward the back). **Z = height** (0 = underside of the carcass bottom; legs and plinth sit at negative Z). Stored as the attribute `axis_standard = 'X=GJERESI;Y=THELLESI;Z=LARTESI'`. |
| Front placement | Fronts sit **in front of** the carcass, at **negative Y**. In templates a front spans y = −20…−2: 18 mm thick, with a 2 mm air gap to the carcass. |
| Legacy GOLA axes | GOLA JSON payloads (`data/gola/*.json`) store **X = depth, Y = width, Z = height**. The engine converts every box with `[x,y,z] → [y,x,z]` (`gola_legacy_to_canonical_transform`, L2569: axes (Y, X, Z)). |
| SketchUp bbox caveat | `bounds.width` = X extent, `bounds.height` = **Y** extent, `bounds.depth` = **Z** extent. Several functions misuse this (see §8 "Suspected bugs"). |
| Attribute dictionaries | `AJ_CABINET_SYSTEM` (cabinet definition level, `DICT`), `AJ_CABINET_PART` (per part group, `PART_DICT`), `AJ_CABINET_PROJECT` (model level, `MODEL_DICT`), `ArmendiLibrary` (Component Finder tag). |
| Booleans | `bool_value(v)`: truthy strings are `1 true yes po on enabled aktiv` (case-insensitive). An empty string returns the default. |
| Rebuild model | A cabinet is **never edited in place**. Every edit merges the persisted overrides with the new request, then **rebuilds a fresh definition from the template** and swaps the instance. This keeps the transform and the floor Z (`update_cabinet` L7366, `rebuild_with_*` L7463/L8298). |

### 0.1 File/path constants (L19–L90)
- UI pages: `ui/index.html` (main), `quick_editor.html`, `part_quick_editor.html`, `module_editor.html`, `cnc_front_editor.html`, `front_editor.html`, `material_editor.html`, `drawer_gola_editor.html`, `drawer_standard_editor.html`, `machine_export.html`.
- User data root: `%LOCALAPPDATA%|%APPDATA%|~/AJ_Cabinet_Production_System/`. It contains:
  - `Materialet_Perdoruesit/` (the user texture folder)
  - `materialet_perdoruesit.json` (user material index)
  - `material_library_folders.json`
  - `machine_materials.json`
  - `production_material_defaults.json`
- Data: `data/catalog_index.json`, `gola_index.json`, `aux_data.json`, `handles.json`, `templates/*.json` (3 610 files), `gola/*.json` (4 540 files).
- Reference SKP masters: `reference_models/G25_BZ_300_1D_ANOD_REFERENCE.skp` (`base_300`, master dims 300×720×560) and `G25_FR_177_1D_2100_BLACK_REFERENCE.skp` (`fridge_177`, 600×2100×560).
  - Both are SHA-256 pinned (`REFERENCE_MASTER_SHA256`, L118).
- Wardrobe masters (L97–L116, SHA-256 pinned):

| Code | File | Name |
|---|---|---|
| `WR-01` | `WR-01-NDARJE-RAFTE` | Dollap me ndarje dhe rafte |
| `WR-02` | `WR-02-NDARJE-POSHT-RAFTE` | Dollap me ndarje poshtë dhe rafte |
| `WR-03` | `WR-03-RAFT-VARRESE` | Dollap me një raft dhe varëse |
| `WR-04` | `WR-04-RAFTE-3-FIOKA` | Dollap me rafte dhe 3 fioka |
| `WR-05` | `WR-05-RAFTE` | Dollap me rafte |
| `WR-06` | `WR-06-XHAM-RAFTE` | Dollap me dyer xhami dhe rafte |
| `WR-07` | `WR-07-50CM` | Dollap 50 cm |
| `KMXH40-K250` | `glass/KMXH40CM_K250.skp` | Vitrinë KMXH 400 — kornizë e zezë / xham i tymosur |

---

## 1. Overview and entry points

This half of `main.rb` contains:
1. Static libraries: machine profiles, GOLA profile families, 50 handle models, default colours and materials, material-role presets.
2. Persistence: project, global and project production-material preferences, role material and texture profiles.
3. Template loading: the catalog, GOLA and Component Finder bridge.
4. The **two geometry builders**:
   - `build_parametric_definition` (standard catalog templates)
   - `build_gola_definition` (handleless GOLA payloads), plus the reference-master and wardrobe-master variants.
5. Post-processing engines that run after the boxes are created:
   - dynamic shelves
   - fridge and column stacks
   - standard and GOLA drawer stack editors
   - front editor (contours)
   - drawer boxes
   - back-panel groove/inset
   - legs, plinth and fillers
   - hardware (hinges, runners, mechanisms)
   - handles
   - AVENTOS metadata
   - door-gap engine
6. Per-part editing: dimension, material and edge overrides, and auto edge-banding.
7. Role-based production materials.
8. Panel labels with Code-128 barcodes.
9. Cabinet transforms: move, rotate, mirror, floor, duplicate.
10. The start of the user material library.

### 1.1 Dialog callbacks (`bind_callbacks`, L989–L1185)
The JS side calls `sketchup.<name>(jsonString)`. Ruby answers through `window.AJ.<fn>(payload)` (`execute_js`, L957).
JS receivers: `bootData`, `receiveTemplate`, `error`, `status`, `refreshData`, `refreshLibraryData`, `activateTab`, `receiveMachineMaterials`, `receiveCutList`, `receiveCabinetParts`, `productionMaterialsChanged`, `receiveUserMaterials`, `receiveMaterialPreview`, `receiveProjectOfferBundle`.

| Callback | Handler → purpose | Line |
|---|---|---|
| `boot` | Sends `{version, catalog, gola, aux+{gola_technical, gola_profile_systems, material_role_presets, project_role_materials, project_role_textures, project_production_materials, accessory_presets, gola_finish_options, handle_models, handle_finish_options, user_materials}, project, cabinets, offers, machine_profiles(id,maker,family,models), machine_materials}` | 990 |
| `loadTemplate` `{code,source}` | `load_template` → `receiveTemplate` | 1004 |
| `insertCabinet` | `insert_cabinet` — builds the definition and starts the interactive PlacementTool | 1011 / def 1350 |
| `insertCabinetAuto` | `insert_cabinet_auto` — places at the next free X (gap 50 mm or `linear_gap_mm`) | 1017 / 1420 |
| `refreshModel` | `refresh_ui` | 1024 |
| `refreshFinderDatabase` | Re-indexes Component Finder, then `refresh_component_finder_library!` | 1025 |
| `newProject` / `saveProject` / `deleteProject` | Project JSON reset/save (new project erases all AJ cabinets) | 1040–1042 / 1187–1230 |
| `selectCabinet` / `deleteCabinet` / `duplicateCabinet` `{pid}` | Select+zoom / erase / copy with +100 mm X offset | 1043–1045 / 5687–5717 |
| `updateCabinet` | `update_cabinet` — full rebuild with new W/H/D and overrides | 1046 / 7366 |
| `arrangeLinear` | Lines all cabinets up along X from 0 with a 20 mm gap | 1047 / 8352 |
| `viewCommand` `{command}` | iso, front, back, left, right, top, zoom | 1048 / 8369 |
| `applyMaterial` `{pid,name,decor,color,scope}` | Paints by scope (all, front, back, body) and persists overrides | 1049 / 8381 |
| `machineMaterialsStatus`, `importMachineMaterialFile`, `importMachineMaterialFolder`, `saveMachineMaterialAlias` | Machine material DB **(P2)** | 1050–1061 |
| `getCutList`, `exportCutListCsv`, `exportBomCsv`, `exportCncJson`, `exportProjectJson`, `importProjectJson`, `saveComponentSkp` | Exports **(P2)** | 1062–1068 |
| `saveOffer`, `deleteOffer`, `printOffer`, `getProjectOfferBundle` | Offers **(P2)** | 1069–1071, 1105 |
| `openDataFolder`, `undo`, `redo` | Misc. (undo/redo call SketchUp, then refresh) | 1072–1074 |
| `frontVisibility` `{pid,visible}` | Hides or shows the `FRONT_ROLES` groups ("open interior") | 1075 / 8730 |
| `rotateCabinet` `{pid,degrees}` | Rotates about Z at the instance origin | 1076 / 8749 |
| `moveCabinet` `{pid,dx,dy,dz,mode}` | Translates in global or local axes | 1077 / 8766 |
| `mirrorCabinet` `{pid,axis}` | Scales −1 in X (default) or Y about the origin | 1078 / 8803 |
| `placeOnFloor` `{pid}` | Translates so that bbox min Z = 0 | 1079 / 8822 |
| `getCabinetParts` `{pid}` | `cabinet_parts_payload` → `{pid,cabinet,source,rows(dynamic_parts_for P2),hardware,gola{...}}` | 1080 / 7406 |
| `updatePart` `{pid,code,length,width,thickness,material,decor,grain,notes,edge,ops}` | Per-part override, then rebuild (sets `geometry_override:true` when a dimension changes) | 1081 / 7493 |
| `resetPart` `{pid,code}` | Removes the override and rebuilds. Component Finder parts are restored from `cf_original_*`. | 1082 / 7600 |
| `setPartEdge`, `setPartsEdgeBatch` | Edge override for one part, or for many (values `KEEP` and `NONE` are supported) | 1083–1084 / 7637, 7648 |
| `applyPartMaterial` | Material and decor override on one part | 1085 / 7725 |
| `applyRoleMaterials` `{…, apply_all}` | Role materials for one cabinet or for the whole project | 1086 / 8477, 8540 |
| `syncSketchupMaterials` | Stores the painted SketchUp material/colour as `visual_material` / `visual_color` overrides | 1097 / 8573 |
| `exportPanelLabels` | HTML labels with Code-128 | 1098 / 8683 |
| `exportGolaOptimizationCsv` | **(P2)** | 1099 |
| `autoEdgeFronts` `{pid,material,thickness_mm}` | ABS on all 4 edges of every Front | 1100 / 7523 |
| `autoEdgeProject` `{material,thickness_mm}` | Role-based edge rules on all cabinets | 1101 / 7559 |
| `applyHardwareSystem` `{pid,mode,preset_code,part_code,count,side,quantity}` / `clearHardwareSystem` | Hardware config, then rebuild | 1102–1103 / 8241, 8282 |
| `selectPartInModel` `{pid,code}` | Enters the instance and selects the part group | 1104 / 8326 |
| `insertReferenceCabinet` `{kind}` | Loads a reference SKP into the PlacementTool | 1106 / 8342 |
| `exportNestingCsv`, `exportNestingDxf` | **(P2)** — CSV at L17277, DXF at L17291 | 1107–1108 |
| `importUserMaterial(Folder)`, `refreshUserMaterials`, `requestMaterialPreview`, `applyUserMaterial`, `deleteUserMaterial(Folder)`, `deleteAllUserMaterialFolders`, `openRoleMaterialFinder` | User material library (mostly **P2**) | 1109–1151 |
| `openModuleEditor` (kind; `custom_parts` → external CustomCabinetPartEditorPro), `openGolaDrawerEditor`, `openStandardDrawerEditor` | Open sub-dialogs **(P2)** | 1129–1144 |
| `setGolaFinish` | **(P2)** | 1152 |
| `print*Report` (CutList, SummaryCutList, Nesting, Abs, Requirements, Assembly, TechnicalExploded, TechnicalShopDrawing, Packing, Production, Hardware, Material, CncOperations), `exportSummaryCutListCsv`, `exportRequirementsCsv`, `openHardwareSource`, `exportDxfBatch`, `openMachineExportCenter` | Reports and exports **(P2)** | 1153–1178 |
| `addWorktopAccessory`, `addBacksplashAccessory`, `addSinkAccessory`, `generateLayoutProductionSet`, `openLastLayoutSet`, `openLayoutOutputFolder` | Layout accessories **(P2)** | 1179–1184 |

### 1.2 Other public/internal entry points in range
- `show_dialog(tab)` (L962): an HtmlDialog of 1420×860 (min 1100×700), `preferences_key 'AJCabinetProductionSystemFull_v560'`.
- `PlacementTool` (L5649): picks a point and inserts at `(x, y, z − definition.bounds.min.z)`, so the cabinet bottom sits on the picked point. It then calls the callback with the instance.
- `insert_cabinet` (L1350) runs this flow:
  1. `merge_project_role_profile_into_request`
  2. `normalize_panel_thickness_request!`
  3. Default dims from the index item `w/h/d` when the request has 0.
  4. For Component Finder items with a real (non-virtual) path: load the finder definition, adopt it, smart-resize, apply role materials and textures.
  5. Otherwise: `load_template` → `build_gola_definition` or `build_parametric_definition`, then PlacementTool, then `apply_project_saved_textures`.
- `next_linear_insertion_point` (L1408): x = max(bounds.max.x of all AJ cabinets) + gap (0 when there are none). The point is offset by −definition.bounds.min, so min corner = (x, 0, 0).
- `schedule_refresh_ui` (L1339): debounce, 80 ms timer with a ticket counter.

---

## 2. Data model

### 2.1 `catalog_index.json` item [data]
`{count, items:[…]}` with 3 610 items. Each item has:

| Field | Type | Meaning |
|---|---|---|
| `code` | string | Unique template code, e.g. `BZ-600-2D` |
| `category` | string | UI category (≈62 values, e.g. `Bazë`, `Muri`, `Sirtarë`, `Kolona`, `AJ-IND — garderoba`, `AVENTOS — HF top / 2 fronte`, `AJ-KËND POSHTË — LAJSNË LIDHËSE`, …) |
| `name`, `description`, `type` | string | Display texts; `type` = cabinet type |
| `file` | string | Template file name in `data/templates/` |
| `w`, `h`, `d` | number | Default width, height, depth (mm) |
| `gola` | bool | Always false in this index |
| `handle_enabled`, `handle_model_code` | bool, string | On "AJ-DOREZA" variants |
| `wardrobe_master` | bool/string | Wardrobe master entries |
| `finder_path` | string | Present only when the index comes from the Component Finder bridge. Either `ajcabinet://<catalog\|gola>/<code>` (virtual, resolved back to AJ JSON) or a real SKP path. |

Template code prefixes (file counts): AJ 1, AV 28, BZ 35, CORNER 46, CRN 5, DR 52, FR 6, GL 194, HDL 500, IB 396, IC 228, IG 340, IL 192, IO 204, IS 170, ISL 7, IT 285, IV 204, IW 504, KL 75, KPRO 35, MR 35, MW 5, OM 4, OPN 15, OV 5, SNK 12, WALL 20, WR 7.

### 2.2 Template JSON (`data/templates/*.json`) [data + used at L4075]
Top-level keys:
- `code`, `category`, `name`, `description`, `cabinet_type`
- `spec`
- `base_dims [W,H,D]`
- `boxes[]` — geometry
- `parts[]` — cut-list formulas
- `hardware[]` — generic BOM
- `warnings[]` — strings
- optional: `hardware_config` (46 files), `aventos` (10), `reference_wardrobe_code` (8)

**Important:** the Ruby engine **does not compute the carcass from `spec`**. All panel geometry is pre-baked in `boxes[].v`, together with stretch vectors `dv`. `spec` is descriptive metadata: it is shown in the UI and supplies defaults (handle, aventos). §3.1 gives the construction rules recovered from the baked data, for a port that wants to generate new templates.

#### `boxes[]` (one per physical solid)
`{code, label, role, color '#RRGGBB', material, decor, grain, v:[8×[x,y,z]], dv:{w:[8×[3]], h:[8×[3]], d:[8×[3]]}}`

- Vertex order (box_vertices_mm, L1957):
  - 0 = (x, y, z)
  - 1 = (x+dx, y, z)
  - 2 = (x+dx, y+dy, z)
  - 3 = (x, y+dy, z)
  - 4–7 = the same at z + dz
- Faces: `FACE_IDS = [[0,3,2,1],[4,5,6,7],[0,1,5,4],[1,2,6,5],[2,3,7,6],[3,0,4,7]]` (L1527).
- `code` usually equals a `parts[].code`, or a parts code plus a suffix. For example `P001-STRETCHER-1` ↔ part `P001-STRETCHER`. Matching rule: `pp.code == box.code || box.code.start_with?(pp.code + '-')`.

#### `parts[]` (cut-list formula per part code)
`{code, name, role, length, width, thickness, quantity, material, decor, grain, edge{front,back,left,right}, category, notes, ops[], d:{w:[3],h:[3],d:[3]}}`
- `length/width/thickness` are the cut sizes at `base_dims`. `d.<axis>` is the derivative of `[length,width,thickness]` per mm of change on that axis (see §4).

#### `hardware[]`
`{code, name, quantity, unit ('copë'|'set'), manufacturer, note}`. Codes seen:
- `AJ-GEN-HINGE` (4 for 2 doors)
- `AJ-GEN-HINGE-PLATE`
- `AJ-GEN-LEG` (4)
- `AJ-GEN-CLIP` (plinth clips, 4)
- `AJ-GEN-DRAWER` (1 set per drawer)

#### `spec` schema [data]
Values are those observed across all 3 610 templates.

| Field | Type | Default / observed values | Meaning |
|---|---|---|---|
| `cabinet_type`, `name` | string | e.g. `Korpus bazë` | — |
| `width_mm`, `height_mm`, `depth_mm` | number | = base_dims | — |
| `material_thickness_mm` | number | 18 (some 16) | Body panel t |
| `front_thickness_mm` | number | 18 (some 16) | — |
| `back_thickness_mm` | number | 4 | HDF |
| `shelf_count` | int | 0–5 | — |
| `shelf_clearance_mm` | number | 1 | Total side clearance |
| `divider_count` | int | 0 or 1 | Vertical dividers |
| `bottom_mode` | enum | `Poshtë anëve` (bottom under the sides), `Ndërmjet anëve` (bottom between the sides) | §3.1 |
| `top_mode` | enum | `Tavan i plotë` (full top), `Traversa` (stretchers) | — |
| `top_placement` | enum | `Ndërmjet anëve`, `Pa tavan — 2 traversa sipër`, `Pa tavan — traversa sipër në të dy krahët` | — |
| `stretcher_depth_mm` / `stretcher_count` | number / int | 100 / 2 (0 or 4 rare) | — |
| `back_mode` | enum | `E jashtme` (external) only | Groove is applied at runtime (§3.5) |
| `back_inset_mm`, `groove_depth_mm`, `groove_offset_mm` | number | 10, 8, 10 | Metadata only. The runtime uses `back_*` overrides. |
| `leg_height_mm`, `plinth_height_mm` | number | 0, 100, 150 | — |
| `material`, `decor`, `grain` | string | `Pllakë melamine`, `Bardhë W1000`, `Sipas gjatësisë` | Body |
| `front_material`, `front_decor`, `front_grain` | string | `MDF i veshur`, `Bardhë mat`, … | — |
| `back_material`, `back_decor`, `back_grain` | string | `HDF / material shpine`, … | — |
| `body_edge` | object | `{front:'1 mm', back:'Pa bordurë', left:'0.4 mm', right:'0.4 mm'}` | Template edge banding |
| `front_edge` | object | `{front,back,left,right: '1 mm'}` | — |
| `front_layout` | object | `{door_count 0–4, horizontal_gap_mm 3, vertical_gap_mm 3 (4), side_gap_mm 2, top_gap_mm 2, bottom_gap_mm 2 (5), overlay true, opening 'Majtas'\|'Djathtas'\|'AVENTOS HF — dy fronte hapen bashkë', zones:[…]}` | — |
| `front_layout.zones[]` | object | `{kind, height_mm (null = auto), width_ratio 1, locked false, linked_group?, pair_index?}`. `kind` is one of `Derë`, `Sirtar`, `Derë xhami`, `E hapur`, `Front HF poshtë`, `Front HF sipër`. | Vertical stack of front rows, top → bottom |
| `gola` | object | `{enabled false, profile_code 'GOLA-L-57', profile_name, orientation 'Horizontal', technical_gap_mm 57, profile_cut_deduction_mm 4, color}` | Legacy, unused by the standard builder |
| `hinge` | object | `{enabled, cnc_enabled, preset_code 'AJ-CUSTOM', manufacturer, model, opening_angle_deg 110, hinge_side 'Majtas', cup_diameter_mm 35, cup_depth_mm 0, cup_edge_distance_mm 5, screw_spacing_mm, screw_row_offset_mm, screw_hole_diameter_mm, screw_hole_depth_mm, top_offset_mm 100, bottom_offset_mm 100, hinge_count 0, custom_positions_mm [], source_url, verified_source, note}` | Descriptive |
| `drawer_system` | object | `{enabled, preset_code 'AJ-WOOD-BOX'\|'HET-AVANTECH-450-H101', manufacturer, model, construction 'Kuti druri'\|'Sistem metalik', nominal_length_mm 0\|450, min_installed_depth_mm, side_height_mm 120\|101, load_kg, side_clearance_total_mm 42, panel_thickness_mm 16, bottom_thickness_mm 4\|16, depth_deduction_mm 20, width_deduction_mm 20, opening_system 'Soft-close', source_url, verified_source, verified_dimensions, note}` | — |
| `mechanisms[]` | object | `{preset_code, category, manufacturer, model, quantity, unit, application, min/max_width_mm, min/max_height_mm, min_depth_mm, load_kg, opening_type, source_url, verified_source, verified_dimensions, note}` | — |
| `glass` | object | `{style 'Xham me kornizë'\|'Xham me kornizë të zezë'\|'Xham i plotë', material, decor, thickness_mm 4, frame_width_mm 60\|40, pane_overlap_mm 8, pane_clearance_mm 2, frame_material, frame_decor, frame_color_hex?, pane_color_hex?, safety_note}`. Also `glass_frame: 'BLACK_ALUMINIUM_40MM'` and `glass_type: 'SMOKED_TINTED'` on 40 files. | — |
| `corner` | object | `{layout, handedness 'Djathtas'\|'Majtas', arm_depth_mm 520 (320/330/460), access_width_mm 450, corner_post_width_mm 70, front_leaf_a_mm, front_leaf_b_mm, source_url, verified_source, technical_note}`. `layout` is one of: `Standard drejtkëndor`, `Kënd i verbër — sirtar + derë`, `Blind PRO — 1 derë / 1 sirtar + derë / 2 sirtarë + derë / 3 sirtarë`, `Blind link — …` (same four), `Kënd L — dy dyer 90°`, `Kënd L — derë palosëse`, `Kënd muri i verbër — 1 derë`, `Kënd L MURI — PALOSËS 180°`, `Kënd L MURI — derë palosëse`. | — |
| `appliances[]` | object | `{appliance_type, preset_code (FRIDGE-COMBI-177, FRIDGE-SINGLE-177, MW-45-TALL, OVEN-MW-TALL, OVEN-MW-TALL-MW, MW-38-TALL…), brand, model, niche_width_mm, niche_width_max_mm, niche_height_mm, niche_height_max_mm, niche_depth_mm, recommended_depth_mm, floor_offset_mm, support_bottom, support_top, ventilation_mm2, ventilation_bottom_mm2, ventilation_top_mm2, source_url, verified_source, technical_note}` | — |
| `filler_left_mm`, `filler_right_mm` | number | 0 | — |
| `end_panel_left/right`, `end_panel_thickness_mm` | bool, number | false (true on 7 islands), 18 | — |
| `handle` | object | `{enabled, model_code, finish_code, position 'auto', offset_mm 45, side?, top_offset_mm?, side_offset_mm?, rotation_deg?}` (HDL-* only) | Read by `handle_config_from_request` |
| `aventos` | object | `{family 'HF', model, front_mode 'BI_FOLD_TWO_PART', linked_fronts 2, open_together true, pair_gap_mm 4, pair_group 'AVENTOS_HF_PAIR_1', behavior}` (may also sit at payload top level) | `apply_aventos_system_metadata` L7893 |
| `part_overrides`, `notes` | object, string | `{}`, `''` | — |
| `system`, `series` | string | Optional | Copied to the attributes |

#### Box/part `role` vocabulary
- Carcass: `SideLeft`, `SideRight`, `Bottom`, `Top`, `Stretcher`, `Back`, `Shelf`, `Divider`, `EndPanelLeft`, `EndPanelRight`
- Fronts: `Front`, `GlassFrameStile`, `GlassFrameRail`, `GlassPane`
- Drawers: `DrawerSide`, `DrawerFrontBack`, `DrawerBottom`, `DrawerRunnerFixed`, `DrawerRunnerMoving`
- Corners: `CornerBlindPanel`, `CornerPost`, `CornerReturnPanel`, `CornerSideA/B`, `CornerBottomA/B`, `CornerTopA/B`, `CornerShelfA/B`, `CornerStretcherA/B`, `CornerBackA/B`
- Appliances: `ApplianceVolume`, `ApplianceSupportTop`, `ApplianceSupportBottom`
- Created at runtime:
  - `GolaAssembly`, `GolaProfile`
  - `HardwareFoot`, `Plinth`, `FillerPanel`
  - `HardwareHandle`, `HardwareHinge`, `HardwareMountingPlate`, `HardwareDrawerRunner`, `HardwareMechanism`, `HardwareFrontLink`
  - `DrawerSideLeft`, `DrawerSideRight`, `DrawerBack` (editor drawer boxes)
  - Wardrobe heuristic roles: `Drawer`, `HardwareRail`, `Hardware`, `Panel`
- Constants:
  - `FRONT_ROLES = %w[Front GlassPane GlassFrameStile GlassFrameRail]` (L8446)
  - `BODY_PANEL_ROLES` (L3429): sides, bottom, top, shelf, stretcher, divider, appliance supports, end panels and all corner panels. These roles are rebuilt when the panel thickness changes.

### 2.3 GOLA payload (`data/gola/*.json`) [data, used at L4558]
`{c, cat, n, d, type, skp, w, h, dp, p:[…], gola:{…}, source_code}`
- `p[]`: `{n (name), c (code), r (role), o [3] (local origin, usually 0), s [3] (size), t [3] (translation), a (rotation in degrees about Z), m [r,g,b]?, notes?, category?}`.
  - Axes are **legacy**: `s = [depth, width, height]`, `t = [y_depth, x_width, z]`.
- GOLA profile records have `r:'GolaProfile'` and codes `…-GOLA-H01-WEB`, `…-LIP-T`, `…-LIP-B`.
  - Only `-WEB` records are used: one record = one extrusion.
  - The name contains `upper` or `central`. Anything else counts as vertical.
- `gola`: `{orientation 'Horizontal'|'Vertical', placement, profiles, upper_gap_mm 57.6, central_gap_mm 70.2, scaled, finish_code, finish, upper_reference_mm [57.6,24.5], central_reference_mm [70.2,24.5], vertical_spacer_zone_mm 30, sources{upper,central,vertical}, profile_system?}`.
- `placement` values:
  - `Sipër + mes rreshtave të fronteve`
  - `Sipër + mes çdo rreshti`
  - `Anësor djathtas`
  - `Qendror mes dyerve`
  - Contains `majtas` → left side.
- `source_code`: the standard template this GOLA variant was derived from. It is used for parity (§3.7).
- `gola_index.json` items: `{code, category, name, description, type, file, w, h, d, gola:true, gola_profile_system 'GOLA-E'|'AJ_STANDARD_REFERENCE', gola_orientation, gola_placement, gola_finish_code}`. The index also has `reference{…}` (envelope notes).

### 2.4 `aux_data.json` [data]
- `categories[]` (31 strings)
- `materials[]` (9): `{material_id, code, name, decor, thickness_mm, sheet_length_mm 2800, sheet_width_mm 2070, grain_direction, material_kind, manufacturer, collection, surface_finish, price_m2, color_hex, texture_path, texture_width_mm, texture_height_mm, texture_rotation_deg, source_url, license_note, note, active}`
- `hinges[]` (93): `{preset_code, manufacturer, model, opening_angle_deg, cup_diameter_mm, cup_depth_mm, cup_edge_distance_mm, screw_spacing_mm, screw_row_offset_mm, screw_hole_diameter_mm, screw_hole_depth_mm, top_offset_mm, bottom_offset_mm, source_url, verified_source, note, active, country, region, search_aliases}`
- `drawers[]` (119): `{preset_code, manufacturer, model, country, construction, nominal_length_mm, min_installed_depth_mm, side_height_mm, load_kg, side_clearance_total_mm, panel_thickness_mm, bottom_thickness_mm, depth_deduction_mm, width_deduction_mm, opening_system, source_url, verified_source, verified_dimensions, note, active, region, search_aliases}`
- `mechanisms[]` (132): `{preset_code, category, manufacturer, model, quantity, unit, application, min_width_mm, max_width_mm, min_height_mm, max_height_mm, min_depth_mm, load_kg, opening_type, source_url, verified_source, verified_dimensions, note, active, country, region, search_aliases}`
- `hardware_database_meta` (version 5.3.0).
- The preset lookup is `aux_preset(mode, preset_code)` (L1844). `mode` is one of `hinges`, `drawers`, `mechanisms`.
- `hardware_global_index_v5_3_0.csv` columns: `type,country,manufacturer,category_or_type,model,preset_code,verified_source,verified_dimensions,source_url,note`.

### 2.5 Handles (`HANDLE_MODELS` L153, overridable by `data/handles.json {version,count,items}`)
50 models H01–H50: `{code, name, style, length_mm, spacing_mm (drill centres), projection_mm, diameter_mm, orientation 'auto'|'horizontal'}`.

| Style | Codes |
|---|---|
| `bar_round` | H01–H10 (96…512, proj 30, Ø10) |
| `bar_square` | H11–H18 (proj 28) |
| `t_bar` | H19–H24 |
| `knob_round` | H25–H30 (Ø20–40) |
| `knob_square` | H31–H34 |
| `cup` | H35–H39 |
| `edge_pull` | H40–H44 |
| `arch` | H45–H47 |
| `recessed` | H48 |
| `tab` | H49–H50 |

Handle finishes: `INOX #A9ADB0`, `BLACK #202124`, `GOLD #C8A85A`, `CHROME #D5D9DD`, `BRONZE #8A6542`, `WHITE #F2F2EF`, `ANTH #4B5055`, `FRONT` (uses the front material).

### 2.6 Materials schema
- `DEFAULT_MATERIALS` (L222): 10 base colours `{id 'DEFAULT-*', name, folder 'Ngjyrat bazë', manufacturer 'AJ Default', code, hex, file (PNG in assets/materials/default), default:true}`.
  - `default_materials` (L8880) adds `path`, `url` (file URI), `thumbnail`, `preview_path`.
- `INDUSTRIAL_DEFAULTS` (L533):
  - body `Iverpllak melamin` 18 mm
  - front `MDF` 18 mm
  - back `HDF` 3 mm
  - plinth `PVC`
  - visual white `#FFFFFF`
- `MATERIAL_ROLE_PRESETS` (L522): suggestion lists per role (body, front, back, plinth, worktop, profile, backsplash, sink).
- **Role material profile** (`default_role_material_profile`, L609; normalized with `normalize_role_material_profile`):
  `{body|front|back|plinth|filler|worktop: {material, decor ('Sipas Material Editor'), thickness}}`. Empty incoming fields fall back to the defaults (worktop: '' / 0). The root attribute writer can also add `legs` (L5625).
- Persistence:
  - Model attributes: `MODEL_DICT.project_role_materials_json`, `project_role_textures_json`, `project_production_material_mode` (`basic`|`real`), `project_production_material_machine` (default `holzher_cut85`).
  - Global file `production_material_defaults.json`: `{production_materials:{mode,machine_id,updated_at}, role_materials:{…}, role_textures:{role:{material_id,name,orientation,mode,scale}}}`. Written atomically via `.tmp` + mv (L562).
  - When a new project has no attributes, the global values become its defaults.
  - Resolution in `role_material_profile_for_definition` (L687): in **real** mode the project profile is authoritative for every cabinet. Otherwise the definition's `role_materials_json` is used, falling back to the project profile.
- Material naming: `material_for(model, key, hex, alpha)` creates or updates the SketchUp material `AJ_<sanitized key>`. `existing_or_aj_material` prefers an existing material with the given visual name.
- `group_material_signature` (L1934) returns `{name, color, texture filename}` of the dominant face material. Comment: the texture path is the physical finish identity, so nesting groups by it.
- Material library folders (`material_library_folders.json`): `{folders:[{path,name}], updated_at}` (L8897–8938). Image extensions: jpg, jpeg, png, webp.

### 2.7 Project data (`MODEL_DICT.project_json`, L1187)
`{id 'PRJ-' + 12 upper hex, name 'Kuzhina e re', client 'Klient', order_no, created_at 'YYYY-MM-DD HH:MM', updated_at}`. `offers_json` holds the offers array **(P2)**.

### 2.8 Cabinet instance summary (`model_cabinets`, L1259) — sent to the UI
- Identity and dims: `pid` (persistent_id), `position` (1-based order), `code`, `source` (`catalog`|`gola`|`component_finder`), `name`, `category`, `cabinet_type`, `width`, `height`, `depth`, `panel_thickness_mm`.
- Back: `back_mount_mode` (default `external`), `back_groove_depth_mm`, `back_inset_mm` (default 8), `back_calculated_width_mm`, `back_calculated_height_mm`.
- Materials and system: `material`, `decor`, `system`, `series`, `profile_finish(_code)`.
- GOLA: `gola_orientation`, `gola_placement`, `gola_profile_system`, `gola_upper_gap_mm`, `gola_central_gap_mm`, `gola_vertical_spacer_mm`, `gola_side`, `gola_mount_mode`, `gola_enabled`, `gola_front_extension_mm` (15 by default for gola).
- Handles: `handle_enabled`, `handle_model_code` (H03), `handle_model_name`, `handle_finish_code` (INOX), `handle_position` (auto), `handle_side`, `handle_offset_mm` (45), `handle_top_offset_mm`, `handle_side_offset_mm`, `handle_custom_length_mm`, `handle_rotation_deg`, `handle_count`.
- Hardware: `hardware_config`.
- Accessories: `leg_height_mm`, `leg_count`, `plinth_enabled`, `plinth_height_mm`, `plinth_setback_mm` (60), `plinth_thickness_mm` (18), `plinth_material`, `filler_side` (none), `filler_thickness_mm` (18), `filler_depth_mm`, `filler_to_floor`.
- Other: `role_materials`, `role_textures`, `part_override_count`, `parts` (part_count), `x`, `y`, `z` (origin mm, 0.1 precision).

### 2.9 Request / override object (`req`, used by insert, update and rebuild)
- Template and dims: `code`, `source`, `width`, `height`, `depth`, `linear_gap_mm`.
- Every key of **`PERSISTED_META_KEYS`** (L5719). These are re-read from the definition on each rebuild (`merge_preserved_overrides`, L5728). Blank incoming values never erase saved ones.
- The key groups are:
  - material, system, panel and back: `material decor system series panel_thickness_mm back_mount_mode back_groove_depth_mm back_inset_mm back_calculated_*`
  - handle: `handle_*`
  - GOLA: `profile_finish(_code) gola_orientation gola_placement gola_profile_system gola_upper_gap_mm gola_central_gap_mm gola_vertical_spacer_mm gola_side gola_mount_mode gola_enabled gola_vertical_* gola_side_front_recess_mm gola_front_extension_mm`
  - accessories: `leg_height_mm leg_count plinth_* filler_*`
  - visual materials: `*_visual_material`
  - shelves: `shelf_count shelf_override_active shelf_spec_json`
  - columns: `column_*` (bottom_section, lower_front_height, fridge_bottom/middle_front_height, oven_height, microwave_height, top_front_raise, lock_total_height, compensation_mode, adjustment_active, adjustment_json)
  - door gaps: `door_gap_enabled door_single_gap_mm door_double_gap_mm door_split_side_enabled door_split_side_mm door_split_center_mm door_split_right_mm door_top_gap_mm door_bottom_gap_mm`
  - JSON blobs and production: `role_texture_materials_json part_overrides_json role_materials_json production_material_mode production_material_machine hardware_config_json drawer_gola_editor_json drawer_standard_editor_json`
- Not persisted, read when present: `part_overrides`, `hardware_config`, `drawer_gola_editor`, `drawer_standard_editor`, `use_reference_master`, `gola_central_visible_gap_mm`, `gola_upper_visible_gap_mm`, `component_editor_native_gola`, `component_editor_lock_column_state`.

### 2.10 `part_overrides` (`part_overrides_json`) — map from part code to an object
| Key | Effect |
|---|---|
| `length`, `width`, `thickness` (>0) | Replace the cut size. The box group is then scaled with `scale_group_to_cut_dimensions` (each bbox axis is matched to the nearest base cut dimension, then scaled from bbox.min). |
| `geometry_override` | true = deliberate manual edit (protects it from the AUTO column cleanup) |
| `material`, `decor`, `grain`, `notes` | Classification |
| `visual_material`, `visual_color` (#RRGGBB) | SketchUp appearance, independent of classification |
| `edge` | `{top,bottom,left,right,material,thickness_mm,color}`. A side value is `''`, `None`, `none` or `—` for no banding, otherwise e.g. `ABS` / `1 mm`. |
| `ops[]` | Appended to the template ops |
| `front_width_mm`, `front_height_mm`, `front_inset_mm`, `front_anchor_x` (left/right/centre), `front_anchor_z` (bottom/top/centre), `front_corners {top_left, top_right, bottom_right, bottom_left: {mode square\|round\|chamfer, value_mm}}` | Front editor (§3.9) |
| `back_mount_auto`, `back_inset_mm` | Written by the back engine |

Op types produced in this range:
- `BACK_GROOVE {name, depth_mm, width_mm, position, back_panel_code}`
- `FRONT_CONTOUR {inset_mm, corners}`
- `HANDLE_DRILL {spacing_mm, model_code}`
- `HINGE_SYSTEM {preset_code, manufacturer, model, side, count, cup_*, top/bottom_offset_mm, screw_*, verified_source, note}`

### 2.11 `hardware_config` (`hardware_config_json`)
`{hinges:{<front code>:{preset_code, count (0 = auto), side left|right|top|bottom}}, drawer:{preset_code, target_code, quantity}, mechanisms:[{preset_code, quantity}]}`.
`resolved_hardware_config` (L1828): when the config is completely empty, a template's `hardware_config` is used as the default.

### 2.12 Part attributes (PART_DICT) written on every generated group
- Always: `code`, `name`, `role`, `material`, `decor`, `grain`, `edge_json`, `cut_length_mm`, `cut_width_mm`, `cut_thickness_mm` (sorted L ≥ W ≥ T, 3 decimals).
- Optional:
  - `category`, `notes`, `nestable` (false for hardware)
  - `technical_placeholder`, `cnc_operation`
  - GOLA notches: `gola_notches_json`, `gola_notch_count`, `gola_drawer_side_machining`
  - Front editor: `front_*`, `front_function` (`DRAWER`|`DOOR`)
  - Fillers: `placement_rule`, `gola_outer_edge_*`
  - Back: `back_*`
  - Hinges and handles: `opening_side`, `hinge_side`, `target_part`, `hardware_preset`
  - AVENTOS: `pair_*`

### 2.13 Definition attributes (DICT) — `apply_root_attributes` (L5537)
- `aj_component=true`, `plugin_version`, `source`, `code`, `name`, `category`, `cabinet_type`, `width_mm`, `height_mm`, `depth_mm`, `template_ref`, `axis_standard`.
- All persisted meta keys, with their resolved defaults.
- `base_dims_json`, `part_overrides_json`, `part_count`.
- Component Finder tag `ArmendiLibrary.{source_path 'ajcabinet://catalog|gola/<code>', display_name, category, code, manufacturer 'Armend Jetishi Edition', smart_collection 'AJ Cabinet', tag_version 3}`.
- Default `role_materials_json`: body = override material or `Iverpllak melamin`, white, panel thickness; front MDF 18; back HDF 3; plinth; legs (`Këmbë teknike`, Ø48).

### 2.14 Machine export profiles (`MACHINE_EXPORT_PROFILES`, L35)
- 31 entries `{id, maker, family, models, type, compat, bridge, note}`.
- `compat` values:
  - `adaptive`
  - `ptx_verified` (HOMAG Cut Rite, PTX Pattern Exchange V1.16)
  - `xml_bridge` (BIESSE OSI XML)
  - `csv_verified` (HOLZ-HER CUT CONTROL 2)
  - `template_native` (HOLZ-HER CUT 85 HHA/NCR, learned from a real sample)
  - `csv_ptx_verified` (SCM Maestro)
  - `vendor_bridge` (GIBEN, SCHELLING, SIGMA)
- The ids include `generic_beam`, `generic_vertical`, `homag_cutrite`, `homag_s100…s500`, `homag_holzma`, `biesse_bopti/sk4/sk6/wn2/wn6`, `holzher_tectra/zentrex/sector/cut85`, `scm_maestro/gabbiani_p/s/g2`, `giben_optisave`, `schelling_hpo`, `sigma_wincut`, `format4_ardis`, `striebig`, `blue_elephant`, `nanxing`, `kdt`, `hold_china`, `radeka_unknown`, `china_oem`, `custom`.
- The exporters themselves are **(P2)**.

---

## 3. Geometry algorithms

### 3.1 Standard carcass construction rules (recovered from the baked templates) [data]
t = body thickness (18), W/H/D = outer size, coordinates as in §0.

| Element | Rule |
|---|---|
| Sides, bottom `Poshtë anëve` | Bottom x 0…W, z 0…t, full depth. Sides x 0…t and W−t…W, **z t…H**. Side cut = (H−t) × D. |
| Sides, bottom `Ndërmjet anëve` | Sides z 0…H (cut H×D). Bottom x t…W−t, z 0…t (cut (W−2t) × D). |
| Top `Tavan i plotë` | Top x t…W−t, z H−t…H, full depth (cut (W−2t) × D). |
| Top `Traversa` | Two stretchers x t…W−t, z H−t…H. Front one at y 0…100, rear one at y D−100…D. Cut (W−2t) × 100, qty 2. |
| Back `E jashtme` | Panel x 0…W, z 0…H, **y D…D+4** (outside the carcass depth). Cut H × W × 4. |
| Shelves | x t+0.5…W−t−0.5 (total clearance `shelf_clearance_mm`=1). Depth D−10 (y 0…D−10). n shelves: pitch p = (z_top_inner − z_bottom_inner)/(n+1). Shelf k (1-based) has **bottom face** at z_bottom_inner + k·p (template). Example: wall 1200, 3 shelves → z 309, 600, 891. |
| Divider (1) | x W/2−t/2…W/2+t/2, between bottom and top (z t…H−t), full depth. |
| End panels (islands) | x −t…0 and W…W+t, y 0…D, z 0…H+leg (observed 0…820 for H=720, leg 100). |
| Fronts (overlay) | Y −20…−2. X from side_gap 2 to W−2. Z from bottom_gap 2 to H−top_gap 2. Gap between doors in a row: 3 → each of 2 doors = (W−4−3)/2. Gap between stacked rows: 3 → for n equal rows, height = (H−4−3(n−1))/n. Zone heights `null` = equal split. |
| Glass door (`Derë xhami`) | Frame of 4 solids, 18 thick at y −20…−2: two stiles of frame width 40 (`GlassFrameStile`, full door height) and two rails between the stiles (`GlassFrameRail`). The pane is 4 mm at **y −5…−1**. It extends past the inner frame opening by `pane_overlap − pane_clearance` = 6 mm on every side. |
| Drawer box (template, wooden `AJ-WOOD-BOX`) | Box height = `side_height_mm` 120, vertically centred on its front. Box width = inner width (W−2t) − `side_clearance_total` 42, so the box sides sit at x t+21. Side and front/back material 16 mm. Front/back fit between the sides. Box y 18…D−32. Bottom 4 mm, inset 10 mm into the box on every side, at the box base. Fixed runners 7 mm thick on the side inner faces (x t…t+7), y 12…D−38, z box_z0+18…+25. Moving runners 5 mm at x t+23…t+28. |
| AVENTOS HF | Two linked fronts (zones `Front HF poshtë/sipër`, `pair_gap_mm` 4, bottom_gap 5) [data] |

All templates also carry the **stretch vectors** that keep these rules exact under resize (§4). A re-implementation can either:
- (a) ship the 3 610 templates as data and implement §4 (recommended, bit-exact), or
- (b) regenerate the boxes from the `spec` rules above.

### 3.2 `build_parametric_definition` pipeline (L4075–L4190)
1. If the payload has `reference_wardrobe_code`, go to the wardrobe master (§6.3).
2. For each `box`:
   1. Compute the vertices `points_from_template_box(box, dims, base_dims)` (§4).
   2. Find the part spec (code match), interpolate the cut dims with `interpolated_part` (§4), and pick up the part override.
   3. If `panel_thickness_mm > 0` and the role is a `BODY_PANEL_ROLES` role, call `adjust_body_panel_vertices` (§3.4) and recompute the cut dims from the vertices.
   4. Merge `apply_part_values(base, override)` → `effective`.
   5. **Industrial default classification.** This step runs unless the override sets a material:
      - `Back` → HDF / Bardhë
      - Glass frame → `Profil alumini` / `E zezë mat` / #151515
      - Fronts → MDF / Bardhë
      - Other panels → `Iverpllak melamin` / Bardhë
      - The visual colour is **white #FFFFFF** for all wood panels unless `visual_*` is set.
      - `GlassPane` alpha is 0.45.
   6. Material key = `"#{material}_#{decor}_#{role}"`.
   7. Create the group with the attributes from §2.12.
   8. `ApplianceVolume` boxes whose text contains furr, oven, mikro or micro are created **hidden** and get `technical_placeholder=true`.
   9. If a dimension override exists, scale the group to the override dims.
3. Post-passes, in this order:
   1. `apply_dynamic_shelves`
   2. `apply_fridge_front_stack_adjustment` (fridge payloads only)
   3. `apply_column_stack_adjustment`
   4. `apply_standard_drawer_stack!`
   5. `apply_front_editor_geometry!`
   6. `append_drawer_box_panels`
   7. `configure_back_panel_mount!`
   8. `append_industrial_accessories`
   9. `append_hardware_systems`
   10. `append_handle_system`
   11. `apply_root_attributes`
   12. `apply_aventos_system_metadata`
4. `part_count` = Σ parts.quantity + accessory count.

### 3.3 Dynamic shelves (`apply_dynamic_shelves`, L6065)
- Runs only when the request contains `shelf_count`. The count is clamped to 0…20.
- The template is the first `Shelf` group.
  - When there is none, the count is forced to 0 and nothing is invented: appliance columns are left untouched.
- X range (`dynamic_shelf_geometry`, L6036):
  - Inner span = SideLeft.max.x … SideRight.min.x.
  - clearance = inner_width − template_width. If that is outside −0.2…6, use 1. Clamp to 0…6.
  - Shelf x = inner_min + c/2 … inner_max − c/2.
  - Y is the template Y. Thickness is the template Z extent.
- Z range: z0 = max top of `Bottom` (default 18); z1 = min bottom of `Top` (default H−18).
- Shelf i: centre z = z0 + (z1−z0)/(n+1)·i. The shelf is **centred** on that z, which differs from the template convention.
- Codes `AJ-SHELF-01…`. Shelf-level overrides (material, decor, edge, visual_material) are read by those codes.
- Material: the dominant material of a carcass panel. Classification comes from the body role profile.
- Stores `shelf_spec_json {length,width,thickness,material,decor,edge_json,side_clearance_mm 1,depth_clearance_mm 10}`.

### 3.4 Panel thickness engine (outer W/H/D stays locked)
`normalize_panel_thickness_request!` (L4057) clamps t to 6…60 and writes it to `role_materials.body.thickness`.

**Standard templates — `adjust_body_panel_vertices`** (L3771, t0 = template thickness, t = target, Δ = t−t0). `remap(axis, a, b)` linearly maps the vertex bounds on that axis to a…b.

| Role | Rule |
|---|---|
| SideLeft | x → [xmin, xmin+t] |
| SideRight | x → [xmax−t, xmax]. xmax snaps to W when it is within max(2·t0, 8). |
| Bottom | If x ≈ [t0, W−t0] (±3), x → [t, W−t]. z → [zmin, zmin+t]. |
| Top | x as for Bottom. z → [zmax−t, zmax], with zmax snapping to H. |
| Shelf, Stretcher, ApplianceSupportTop/Bottom | If inside the sides (xmin ≥ t0−2.5, xmax ≤ W−t0+2.5), x → [xmin+Δ, xmax−Δ] (keeps the clearances). The thinnest axis → centre ± t/2. |
| Others (dividers, corner panels, end panels) | Thinnest axis → centre ± t/2 |

The cut dims are recomputed from the final vertices, and the override `thickness` is set to t.

**GOLA payloads — `adjust_gola_structural_box_for_thickness`** (L3478). This anchor-based variant works in legacy axes with tol = max(2.6, 0.18·t0):
- **Width anchors (Y legacy):**
  - A left edge ≈ t0 → t + extra·sx.
  - A left edge ≈ 0 → 0.
  - A right edge ≈ W−t0 → W−t−extra·sx.
  - A right edge ≈ W → W.
- **Thickness axis:**
  - Sides, dividers and end panels → axis 1. Bottom, top, shelf, stretcher and supports → axis 2. Otherwise the smallest axis.
  - If the panel touches 0 → [0, t]. If it touches the max → [max−t, max].
  - Otherwise it is centred, with the centre scaled.
  - EndPanelLeft at 0 → [−t, 0]. EndPanelRight at W → [W, W+t].
- **Vertical panels:** their z0 and z1 are re-anchored the same way against t0 and H−t0.
- Appliance GOLA parts that come from the source plan use `adjust_gola_source_anchored_box_for_thickness` (L3598) instead. It converts to canonical vertices, runs the standard rule and converts back.

**Reference SKP masters — `apply_reference_master_panel_thickness!`** (L3669) applies the same anchor rules to the live groups through `resize_entity_parent_axis_bounds!`: scale along one axis from bbox.min, then translate to the new min.

### 3.5 Back panel mount (`configure_back_panel_mount!`, L3979)
- Mode: `back_mount_mode`. The values `groove`, `kanal`, `me_kanal` and `inset` all mean **groove**; anything else is **external**.
- Groove depth g: default 8, clamped to 1…(body_t − 2).
- Inset i: default 8, clamped to 0.1…80.
- **External:** the back spans x 0…W, z 0…H (no move).
- **Groove:** the back is sized by the inner carcass faces plus the groove depth:
  ```
  x0 = max(SideLeft.max.x − g, 0)    x1 = min(SideRight.min.x + g, W)
  z0 = max(Bottom.max.z − g, 0)      z1 = min(Top.min.z + g, H)
  ```
  Without a Top, H − body_t is used. The back is then moved so its **centre** is i mm in from the rear edge of the sides (`position_back_panel_inset!`, L3933). The rear side is detected by comparing the back's centre with the body centre.
- The cut is written as `cut_length = back_h (z1−z0)`, `cut_width = back_w (x1−x0)`, `thickness = role back thickness` (default 3).
- The part override `length/width` gets the note `"Shpinë në kanal {g} mm; e futur {i} mm nga skaji i pasëm"`.
- **Groove ops:** a `BACK_GROOVE {depth_mm: g, width_mm: back_t}` op is added to the part overrides of SideLeft, SideRight, Bottom and Top. It is removed when the mode is external.
- Stored as `back_calculated_width_mm` and `back_calculated_height_mm`.

### 3.6 Legs, plinth and fillers (`append_industrial_accessories`, L2029)
- **Legs:** h = clamp(leg_height_mm, 0, 300).
  - Count = `leg_count`, or 6 when W > 1000, else 4.
  - Cylinders Ø48 (`ACCESSORY_PRESETS.leg_diameter_mm`), 18 segments, z −h…0.
  - mx = clamp(0.10·W, 45, 90); my = clamp(0.12·D, 55, 90).
  - Positions: (mx,my), (W−mx,my), (mx,D−my), (W−mx,D−my), plus (W/2,my), (W/2,D−my) for 6 legs.
  - Codes `LEG-n`, role `HardwareFoot`. Default colour white, or `leg_visual_material`.
- **Plinth:** built only when `plinth_enabled` **and** leg h > 0.
  - Height ph = `plinth_height_mm` or the leg height, capped at the leg height.
  - Setback = `plinth_setback_mm` or 60. Thickness = 18 (clamp 3…40).
  - Box (0, setback, −ph) of size W × pth × ph, code `PLINTH-FRONT`, role `Plinth`, cut W × ph × pth.
  - Aluminium material → grey #9EA4AA.
- **Fillers / decorative side panels:** `filler_side` is none, left, right or both.
  - Thickness ft = 18 by default. Depth fd = D + 20 by default. y starts at −20, so the panel covers the front overlay.
  - If `filler_to_floor` and the legs are > 0: z −leg…H. Otherwise z 0…H.
  - Left panel at x = −ft. Right panel at x = W.
  - **v5.6.77 GOLA rule:** if the filler is on the same side as an active *vertical* GOLA, its inner face is placed at the real GOLA assembly bbox outer edge: left x = min(edge − ft, −ft), right x = max(edge, W). The panel never goes inside the carcass. `placement_rule` is set to `GOLA_OUTER_EDGE_LEFT|RIGHT`.
  - Codes `FILLER-L/R`, role `FillerPanel`.
- `industrial_accessory_count` = legs + 1 (plinth) + 1 or 2 (fillers).

### 3.7 GOLA handleless builder (`build_gola_definition`, L4558)
Dispatch order:
1. If the drawer-GOLA editor is active → `build_gola_definition_drawer_editor_v573` (L5066).
2. If `reference_master_family` returns `base_300` or `fridge_177` → reference master (§6.2). `base_300` is picked for the exact `G25-BZ-300-1D-ANOD` at 300×720×560, or with `use_reference_master` and matching dims. `fridge_177` needs `use_reference_master`, a FR-177-NJEDERE-2100 source with 2 fronts at 600×2100×560. No master is used when any custom vertical-GOLA option is set.
3. Otherwise the parametric GOLA build below.

**Scaling:** sx = W/w, sy = D/dp, sz = H/h. For a legacy part, `s2 = [s0·sy, s1·sx, s2·sz]` and `t2 = [t0·sy, t1·sx, t2·sz]` (proportional).

**Profile selection:** `gola_profile_system` (default `AJ_STANDARD_CLEAN`) → keys for upper, central and vertical. Vertical is `vertical_fridge` for fridge payloads, otherwise `vertical_tall`.

| System | Upper (h×d) | Central (h×d) |
|---|---|---|
| AJ_STANDARD_CLEAN (default) | upper_clean 57.6×24.5 r5 | central_clean 73×26 r5 |
| AJ_FLAT_57_60 | 57×19.6 r4 | 60×24.3 r4.6 |
| AJ_SLIM_45_60 | 45×20 r4 | 60×22 r4 |
| AJ_DEEP_57_73 | 57.6×27 | 73×30 |
| AJ_SOFT_C | 60×24.3 r6 | 73×26 r7 |
| AJ_SQUARE_C | 50×22 r2 | 68×24 r2 |
| AJ_ROUND_C | 58×25 r10 | 72×27 r10 |
| AJ_MINI | 40×18 r3 (wall 1.4) | 52×20 r3 |
| AJ_WIDE | 65×26 r6 (wall 1.8) | 80×28 r6 |
| AJ_J_PULL | 52×23 r4 | 66×25 r4 |
| AJ_L_CLASSIC | L 57×25 return 12 r2 | L_DOUBLE 73×26 return 13 |
| AJ_L_SLIM | L 45×20 return 10 | L_DOUBLE 60×22 return 11 |
| AJ_L_DEEP | L 60×28 return 14 | L_DOUBLE 80×30 return 15 |

- Vertical profiles:
  - `vertical_side_18` (fridge): projection 30, overall 48.3 × 36.5, panel 18.
  - `vertical_oven`: projection 30, envelope 37.
  - Stock lengths: horizontal 3900/4100 (mini/slim also 3000), vertical 4500.
- Other GOLA_TECH keys:
  - `gola_top` (21.3 wide, lip 18.6, groove 8, machining 3, board 18)
  - `vertical.spacer_mm` 30, recommended screw 4.2×25
- Legacy alias keys `upper`, `central`, `*_flat`, `*_smooth` and `gola_r_central` resolve to the clean geometry.
- Machining height = section height. Machining depth = section depth. `machining_radius_mm` is per profile.

**Horizontal notches** (`gola_horizontal_notches`, L3111). One notch per WEB record:
```
upper:   z0 = t.z·sz ; z1 = min(z0 + cut_h, H) ; profile_z0 = z0
central: c = t.z·sz + s.z·sz/2 ; z0 = c − cut_h/2 ; z1 = c + cut_h/2 ; profile_z0 = c − profile_h/2
depth = machining_depth ; radius = machining_radius
```
The central profile stays centred on the old gap centre, even when the new family is shorter.

**Front layout around the profiles** (`gola_horizontal_front_layout`, L3161):
- Visible gaps: `gola_central_visible_gap_mm` default 30, `gola_upper_visible_gap_mm` default 30.
- For each front with centre c_f:
  - If a central centre exists below c_f: `z0 = c_below + 15`.
  - If one exists above: `z1 = c_above − 15`.
  - The top-most front of a cabinet with an upper profile gets `z1 = H − 30`.
  - The front is dropped from the layout when its height is < 10.
- Comment: the profile continues behind each front, so the overlap is implicit. The attribute `gola_central_front_overlap_mm` is fixed at 15, but the true overlap with a 73 mm profile is (73−30)/2 = 21.5.

**Carcass clearance:**
- Any non-side/front/back part whose Z range overlaps a notch, and whose front edge lies between 0 and the notch depth, has its front edge pushed back to y = depth. Its depth shrinks by the same amount.
- **Sides** get a machined contour (`add_notched_side_panel`, L3239), described below.

**Side-panel contour** (`add_notched_side_panel`). The 2D path is in (x = depth from the front plane, z):
- Notches are clamped to the panel and sorted top → bottom. Only true overlaps are merged (keeping the max depth and max radius).
- The path starts at (0, z_top), or at (notch_depth, z_top) when the top notch reaches the top edge.
- For each notch [lo, hi] with depth `dep` and r = min(radius, dep/2, (hi−lo)/2):
  `(0,hi) → (dep−r,hi) → arc to (dep,hi−r) → (dep,lo+r) → arc → (0,lo)`.
  When the notch touches the top or bottom edge, the return to the front corner is skipped.
- The path ends with `(0,z0)`, `(D,z0)`, `(D,z_top)`. It is extruded by the side thickness.
- Stores `gola_notches_json [{z0,z1,depth_mm,radius_mm,profile_code,manufacturer,kind}]`.
- If face creation fails, a plain box is created and `gola_notch_error` is set.

**Profile extrusion sections** (L2694–L2804). The section is in (x = −depth, z), extruded along the width from y0 = 2 for length W − 4. It is drawn as thin-wall strips of thickness `wall_mm`:
- **Upper C:** `(1,h) → (d−r,h) → arc(90→0) → (d,r) → arc(0→−90) → (d−22,0)`, mirrored to x → −x. Plus a retaining return from (−1,h) to (−1,h−4). The radius is r = clamp(5, 2, h/2−0.8).
- **Central C:** `(1,h) → … → (1,0)`, mirrored. Returns at both ends, 3 mm long.
- **Upper L:** base `[[-1,0],[-1,h],[-d,h],[-d,h−ret]]`, rotated 180° inside the envelope: (x, z) → (−(d+1) − x, h − z). ret = clamp(return, 6, d−2).
- **Central L_DOUBLE:** `[[-d,h−ret],[-d,h],[-1,h],[-1,0],[-d,0],[-d,ret]]`, same rotation. ret = clamp(return, 6, h/3).
- **Vertical:** the XY section `(0,0) → (p−5,0) → arc → (p,dep−5) → arc → (0,dep)`, extruded along Z. It is mirrored in Y for the left side and placed at the selected side's X.
- All profiles go into **one component**, `GOLA — Profil komplet` (role `GolaAssembly`, code `<c>-GOLA-ASSEMBLY`). Internal edges are softened.
- `align_generated_gola_to_reference!` mirrors the component in Y if its depth sign differs from the reference master. The expected sign is −1: the profile sits on the front side.

**Vertical GOLA:**
- The side is `gola_side`, or comes from the placement text.
- **Fridge:** the whole profile moves *outside* the carcass side (t.y += W − min_profile_y; mirrored for left). The front uses the full width W − 4 at y = 2. In the drawer-editor variant, 48.3 mm is reserved on the GOLA side instead: front = W − 48.3 − 2.
- **Non-fridge:** when the requested side ≠ the source side, the fronts and profiles are mirrored: y' = W − (y + w).
- **Column appliances** (oven/microwave with the source plan): the profile length = source length + ΔH and keeps the source Z. Otherwise length·sz.
- **v5.6.75 opt-in recess** (`gola_vertical_side_recess_enabled`, appliances only):
  - The carcass side on the GOLA side is shortened at the front by `gola_side_front_recess_mm` (default 18).
  - The profile is moved inward in depth by `gola_vertical_profile_inset_mm` (default 18).
- **v5.6.76 extra options:**
  - `gola_vertical_profile_width_mm` (12…150) overrides the section envelope.
  - `gola_vertical_lateral_inset_mm` moves the profile toward the interior.
  - `gola_vertical_front_auto_width` sets the front width = W − left_reveal − right_reveal (defaults 2/2). With `gola_vertical_front_manual_width_mm`, that width is aligned to the non-GOLA side.

**GOLA disabled** (`gola_enabled=false`, `gola_disabled_front_layout`, L4212):
- No profiles and no notches.
- Horizontal: fronts are grouped into levels (z within 3 mm). The levels are redistributed proportionally between z = 2 and H − 2 with 2 mm gaps; the last level takes the remainder.
- Vertical: every front is placed at y = 2 with width W − 4.

**Appliance parity** (`gola_appliance_source_geometry_plan`, L6326):
- Applies to GOLA oven/microwave variants whose `source_code` template has `ApplianceVolume`.
- Every GOLA part is matched to a standard source box of the same role:
  - First by code suffix (strip `P\d+-`).
  - Otherwise by the minimum L1 distance between bounds.
- The **standard box's stretched bounds** (§4) are used directly, so resizing behaves exactly like the standard cabinet.
- Fallbacks:
  - `apply_fridge_gola_height_rule!` (L6661): only the top front, the sides and back (when full height) and the Top take ΔH.
  - `apply_gola_oven_microwave_height_rule!` (L6500).
  - Microwave-only supports get the full depth D (L6548).
- Hidden `ApplianceVolume` placeholders are injected from the source (`ensure_column_appliance_placeholders!`, L902), so the editors see the same zones.

### 3.8 Fronts — fridge and column stacks
**Fridge** (`apply_fridge_front_stack_adjustment`, L6234). Fronts are sorted by Z:
- bottom = first, middle = second when there are ≥ 3, top = last.
- The bottom and middle heights are fixed: user values `column_fridge_bottom/middle_front_height_mm`, or else the current heights.
- The original gaps between fronts are kept.
- The top front runs from (middle top + gap) to (H − original top gap), i.e. it is AUTO. It is never frozen as a part override.
- The change is aborted when the top front would be < 80 mm.

**Oven/microwave column** (`apply_column_stack_adjustment`, L6897). It is active when `column_adjustment_active`, or when any `column_*` value is > 0. Fridges are excluded.
1. base_plane = lowest `ApplianceVolume` bottom, or else the top of `ApplianceSupportBottom`.
2. Lower front = the highest front whose top ≤ base_plane + 15.
3. Δ comes from `column_lower_front_height_mm` (new plane = lower.z0 + h + current gap) or from `column_bottom_section_mm` (absolute plane).
4. Every stack member (supports, volumes, and any non-front part inside the stack Z range, excluding sides, back, top, bottom, hardware and GOLA) is translated by Δ. The lower front is scaled from its bottom to the new height (min 50).
5. Each appliance (`OVEN`/`MICROWAVE` by name) is resized to `column_oven_height_mm` / `column_microwave_height_mm`. Everything above it moves by the difference.
6. The top front is the AUTO compensator. Its canonical reference is taken from the source template (`column_top_front_reference`, L6826):
   - `stack_offset` = top front z0 − stack top (e.g. −2)
   - `top_reveal` = H − top front z1 (e.g. 2)
   - New top front: z0 = final stack top + offset + `column_top_front_raise_mm`; z1 = H − reveal.
   - The change is aborted when the top front would be < 100 mm.
   - Without a reference: old height − (Δ + Σ appliance Δ + raise).
7. The metadata goes to `column_adjustment_json` (mode `APPLIANCE_STACK_ABSOLUTE_AUTO_TOP_V5639`).

### 3.9 Front editor (`apply_front_editor_geometry!`, L1695) — the CNC front contour
- Applies to `Front` groups that have an active override (width, height, inset or a non-square corner).
- New size w × h, anchored left/right/centre in X and bottom/top/centre in Z.
- `front_inset_mm` moves the front *into* the carcass by the inset (opposite of the outside sign).
- `front_profile_polygon_mm` (L1580) builds the outline:
  - Corners TL, TR, BR, BL; mode `square`, `round` or `chamfer`; value clamped to min(w,h)/2 − 0.1.
  - Arc segment count = clamp(ceil(r/8), 4, 18).
  - Chamfer = two points at distance v from the corner.
  - Consecutive duplicate points are removed.
- The polygon is extruded through the front thickness, and the original group is replaced while keeping all attributes.
- The cut list gets an `ops` entry `FRONT_CONTOUR {inset_mm, corners}` (`apply_front_row_override!`, L1753).

### 3.10 Drawer stack editors
**Standard editor** (`drawer_standard_layout_bundle`, L2875; `apply_standard_drawer_stack!`, L2945).
Config: `{enabled, rows:[{code ('AJSTD-FRONT-%02d'), name, type 'drawer'|'door', height_mm, auto_height}] (≤12), top_reveal_mm, bottom_reveal_mm, front_gap_mm (default 3), drawer_box{…}}`.
1. `available = H − top_rev − bot_rev − gap·(n−1)`.
2. Only **one** AUTO row is kept (the lowest). It gets `available − Σ fixed` (min 10).
3. With no AUTO row: all-zero heights → equal split; individual zeros → 140.
4. Rows are stacked top → bottom from `H − top_reveal`.
5. Overflow (cursor < bottom_reveal − 0.5) raises an error.
6. All fronts are rebuilt as rectangles over the union X and Y of the old fronts. Material and edges are copied from the top front.

**GOLA drawer editor** (`drawer_gola_layout_bundle`, L2987).
- Rows come from the payload fronts (sorted top → bottom) with per-row `{type, height_mm, auto_height, gola_above (default true)}`.
- Defaults: reveals 2 (valid 0…50), front_gap 3, upper visible gap 30, central visible gap 30.
- The gap above row i is:
  - with `gola_above`: upper gap for i = 0, central gap otherwise;
  - without it: top_reveal for i = 0, front_gap otherwise.
- An AUTO row takes `H − bottom_reveal − Σ gaps − Σ fixed`.
- Each `gola_above` row creates a notch:
  - upper: profile at H − profile_h, cut z H − cut_h … H;
  - central: centred in its visible gap.
- The same notch list machines the sides **and** places the profiles. Turning a middle GOLA off therefore removes both the profile and the notch.
- In the v573 builder all template WEB profiles are skipped. Profiles are regenerated from the plan at y0 = 2 with length W − 4.

**Drawer box panels** (`append_drawer_box_panels`, L7935). These are built only for editor rows of type `drawer`:
- Preset: `drawer_box.preset_code`, otherwise `hardware_config.drawer.preset_code`, looked up in `aux.drawers`.
- **Metal system**: the preset code matches TANDEMBOX, LEGRABOX or MERIVOBOX, or the construction contains `sistem metalik`. `box_mode` overrides this (`metal_bottom_only` / `wood_box`).
- Parameters (box_cfg → preset → default):

| Parameter | Default |
|---|---|
| side_t | 16 |
| bottom_t | 16 |
| side_h | 120 |
| width_ded | `side_clearance_total_mm` → 42 |
| depth_ded | 20 |
| nominal depth | `nominal_length_mm` → max(D−55, 250), always ≤ D−35 |

- Formulas:
  ```
  inner_w = max(W − 2·t_body, 80)
  bottom_w = max(inner_w − width_ded, 60)
  bottom_d = min(max(nominal − depth_ded, 100), D − 45)
  x0 = (W − bottom_w)/2 ; y0 = max(front_inset_mm, 35)
  z0 = clamp(front.z0 + max(bottom_offset_from_front_mm, 22), t_body + 5, front.z1 − bottom_t − 8)
  ```
- Bottom code `DRAWER-BOTTOM-{i}-{front}`, role `DrawerBottom`, nestable, no edges.
- For **wood** boxes only: sides at x0 and x0 + bottom_w − side_t, size side_t × bottom_d × side_h, on top of the bottom. Back between the sides at the rear: (bottom_w − 2·side_t) × side_t × side_h.
- Metal systems produce **only the bottom**. The sides are hardware and stay out of the cut list.

### 3.11 Handles (`append_handle_system`, L2466; `create_handle_geometry`, L2328)
- Enabled only for `source == 'catalog'` (never on GOLA), via `handle_enabled` or `spec.handle.enabled`.
- Config (`handle_config_from_request`, L2158):
  - model H03, finish INOX, position auto
  - side ∈ auto, left, right, center
  - offset 45 (0…2000); `top_offset_mm` and `side_offset_mm` are independent and fall back to the offset
  - `custom_length_mm`
  - rotation snapped to 0, 90, 180 or 270
- Targets: every `Front`/`FRONT_ROLES` group. Fallback: groups whose name contains front, derë or sirtar.
- **Orientation:** model orientation if fixed. Otherwise horizontal for drawers (`sirtar`/`drawer` in the name) or position top/bottom. Otherwise vertical when height > 1.2·width.
- **Position auto:**
  - drawer → `top`
  - vertical → opposite the opening (`opening` contains Majtas → right; Djathtas → left; default right)
  - horizontal → `top`
- **Outside face:** sign = −1 when the front centre Y ≤ the body centre Y. outer_y = front min.y (or max.y). The bar sits at outer_y + sign·projection.
- Length = custom or model length, clamped to 20…(front side − 40). Projection ≥ 8. Diameter ≥ 4.
- **Vertical** (bar_round, t_bar, arch, bar_square):
  - z0 = zmax − top_offset − length, clamped to 5 mm inside the front.
  - x = edge ± side_offset ± dia/2 (or the centre).
  - Supports: 2 at z0 + 12 and z0 + len − 12 (t_bar: 1 at the middle). Support Ø = max(0.38·dia, 2).
  - Other styles are forced horizontal.
- **Horizontal:**
  - x0 = xmin + side_off (left), xmax − side_off − len (right), or centred; clamped 5 mm inside.
  - z_bar = zmax − top_offset (axis), clamped to dia/2 + 2.
  - Per style:
    - round/arch: rod + 2 supports at ±12
    - t_bar: 1 central support
    - square: box rod (projection·0.22 deep) + 2 square posts
    - knob_round: stem Ø 0.22·dia + cap 7 mm
    - knob_square: cap dia × 7 × dia + stem
    - cup: shell height max(2·dia, 16) with 8 mm ends
    - edge_pull: 12 × 18 block at the top edge + 18 × 6 lip
    - recessed: 28 mm plate + inner 10 mm slot
    - tab: 22 mm tab at the top edge
- Fallback: a simple 8×10 bar. `ensure_handle_outside_front!` forces ≥ 6 mm visible projection. The rotation is applied about the Y axis at the handle centre.
- Each handle becomes a **real component**, `AJ Doreza Hxx`, role `HardwareHandle`, with `drill_spacing_mm` and `nestable=false`.
- BOM row (`handle_rows_for`, L2544):
  - `{code: model, name 'Doreza …', length = model length, width = diameter, thickness = projection, quantity = handle_count}`
  - ops `HANDLE_DRILL {spacing_mm}`, notes `"Distanca vrimave … • pozicioni … • rrotullim …°"`

### 3.12 Hinges, runners and mechanisms (`append_hardware_systems`, L8037)
- **Hinge count** (`hardware_assignment_count_for_height`, L7757): **h ≤ 900 → 2, ≤ 1500 → 3, ≤ 2200 → 4, else 5**. For side hinges h is the door height; for top/bottom hinges it is the door width.
- **Hinge positions:**
  - count ≤ 2 → [zmin + bottom_offset, zmax − top_offset]. The offsets come from the preset, default 100/100.
  - Otherwise `count` points evenly spaced between those two.
- **Cup:** radius max(cup_Ø/2, 17.5); depth preset or 12.5; edge distance preset or 4.5.
  - Centre offset from the hinge edge = r + edge (e.g. 17.5 + 4.5 = 22).
  - Cylinder along the thickness axis, starting at front min + 1, length min(depth, t − 2).
  - Code `HW-HINGE-<front>-n`.
- **Mounting plate:** 4 × 40 × 24 on the inner face of the matching side (or under the top / on the bottom for top/bottom hinges). Placed 20 mm back from the side's front edge, centred on the hinge Z (−12).
- The door gets `opening_side` (used for the opening animation).
- **Drawer runner placeholders** (`hardware_config.drawer`):
  - Targets: editor drawer rows, or fronts named sirtar/drawer, or codes containing DRAW / FRONT-S, or `target_code`.
  - Per drawer: 2 boxes 12 × len × 20 at x = t + 8 and W − t − 20, y 35, z = front centre − 10.
  - len = preset nominal, else max(D − 70, 250), always ≤ D − 35.
- **Mechanisms:**
  - `BLUM-AVENTOS-HF`:
    - 2 side boxes 42 × clamp(0.28·D, 75, 125) × clamp(0.22·H, 90, 190) at x = 28 and W − 70, z0 = min(max(0.56·H, 160), H − mh − 35).
    - Fold links at H/2 (3 links when W ≥ 700 at 0.18/0.50/0.82·W, else 2 at 0.28/0.72·W).
  - Others: a neutral envelope box.
  - All are flagged visual placeholders, not OEM geometry.
- `apply_hardware_system` (L8241) validates a mechanism against the preset `min/max_width_mm`, `min/max_height_mm` and `min_depth_mm`. Albanian error messages are raised.
- **BOM rows** (`hardware_rows_for`, L8210):
  - hinge preset × count per door (notes `"Dera: … • Ana: …"`)
  - drawer preset × quantity (length = nominal)
  - mechanism × quantity
  - Hinge CNC op: `hardware_ops_for_part` (L8192).

### 3.13 Door-gap engine (`apply_user_door_gap!`, L7221)
It runs after every `update_cabinet` / `rebuild_with_definition_overrides` when `door_gap_enabled` is set. Only **direct** front groups are touched (nested bounds are in local coordinates).

**Parameters**

| Parameter | Default | Clamp |
|---|---|---|
| single | 4 | 0…30 |
| double | 4 | 0…30 |
| split side | = double | — |
| centre | 4 | — |
| right | = side | — |
| top | 3 | — |
| bottom | 3 | — |

When split mode is off, outer = centre = right = double.

**Steps**
1. **Rows:** fronts whose Z overlap > 50% belong to the same row.
2. **Vertical:** only full-height doors are resized. A door counts as full height when its height ≥ 70% of H and both its ends lie within 20% of H from the carcass bottom and top. The door is then set to z = body_z + bottom … body_z + H − top.
3. **Two doors:** `w = (W − outer − centre − right)/2`. The left door is placed at base_x + outer, the right door at base_x + outer + w + centre. Skipped when W ≤ the sum of the gaps + 60.
4. **One door:** width W − 2·single, placed at single.
5. Every result is **measured and verified to 0.1 mm**. A mismatch raises an error such as "Gap majtas: u kërkua … u mat …".

### 3.14 Glass frames
Glass geometry is entirely template-baked (§3.1). At runtime only the classification is forced: frames are `Profil alumini` / `E zezë mat` / #151515, and panes are translucent (alpha 0.45). Wardrobe and vitrine masters infer `GlassPane`, `GlassFrameStile` and `GlassFrameRail` from names or materials (`infer_wardrobe_role`, L3340).

---

## 4. Stretch vectors (`dv`) and cut-size derivatives (`d`)

### 4.1 Vertex stretching (`points_from_template_box`, L1511)
Each of the 8 vertices i has three 3-vectors `dv.w[i]`, `dv.h[i]` and `dv.d[i]`. With Δw = W − W0, Δh = H − H0 and Δd = D − D0 (base_dims = [W0, H0, D0]):
```
P'_i = P_i + dv.w[i]·Δw + dv.h[i]·Δh + dv.d[i]·Δd       (component-wise, each dv is [kx,ky,kz])
```
Typical coefficients (BZ-600-2D / DR-600-3F):

| Element | dv.w | dv.h | dv.d |
|---|---|---|---|
| SideLeft | 0 | top vertices z += 1·Δh | rear vertices y += 1·Δd |
| SideRight | all x += 1·Δw (moves) | top z += Δh | rear y += Δd |
| Bottom / Back / Stretcher | right vertices x += Δw (stretches) | Back: top z += Δh; Stretcher: all z += Δh (moves up) | rear stretcher: all y += Δd |
| Front in a 3-drawer stack | right x += Δw | bottom vertices z += (k−1)/3·Δh, top vertices z += k/3·Δh (k = row from the bottom) | 0 |
| Fixed-height parts (appliance volumes, lower fronts in columns) | — | 0 on both ends (fixed) | — |
| Parts anchored to the top | — | 1 / 1 (moves) | — |
| Parts that take the change | — | 0 / 1 (stretches) | — |

Equal drawer fronts therefore keep their equal split and the 3 mm gaps under any H. Fixed-height appliance niches are encoded as dv.h = 0, so a column never scales its oven.

### 4.2 Cut-size interpolation (`interpolated_part`, L1778)
```
[L, W, T] = [length, width, thickness] + d.w·Δw + d.h·Δh + d.d·Δd ;  each value = max(v, 0.1), rounded to 3 decimals
```
Examples: Side `d = {h:[1,0,0], d:[0,1,0]}`, Back `{w:[0,1,0], h:[1,0,0]}`, one of 2 doors `{w:[0,0.5,0], h:[1,0,0]}`.
When a body-thickness override is active, the cut dims are taken from the final vertices instead (sorted descending).

### 4.3 GOLA payload scaling
GOLA payloads have no dv. They scale proportionally (§3.7), except where the source-geometry plan maps them to their standard template. `gola_column_vertical_plan` (L6568) also derives per-part `bottom_coeff` and `top_coeff` from the source `dv.h` z-coefficients. It is used by `apply_gola_column_height_rule!`: z0 += bc·ΔH, z1 += tc·ΔH.

### 4.4 Reference-master width adaptation (`adapt_base_reference_width`, L4438)
Δ = W − 300.
- SideRight and the right-hand feet are **translated** by Δ.
- Bottom, Stretcher, Back, Shelf, Front, Plinth and GolaAssembly are **stretched** by Δ along width, from their bbox min.
- Fronts of reference masters are additionally stretched +`gola_front_extension_mm` (default 15) in Z.

---

## 5. BOM, edge banding, cut list, labels

### 5.1 Hardware and BOM quantities
- Generic template BOM: see `hardware[]` (§2.2).
- Runtime BOM rows: hinges (§3.12 count table), drawer systems, mechanisms, handles (count = number of fronts that got a handle) and legs (count 4/6).
- Plinth: 1 panel per cabinet when enabled. The cut list treats it as a panel (`Plinth` role, non-nestable in Component Finder parts).

### 5.2 Edge-banding rules
- **Template defaults [data]:**
  - body: front 1 mm, back none, left/right 0.4 mm
  - fronts: 1 mm on all four edges
- **Auto edge for a whole project** (`automatic_edge_for_role`, L7542). Default material `ABS`, thickness 1.0. The edge keys are `top/bottom/left/right` of the cut-list rectangle.

| Roles | Banded edges |
|---|---|
| Front, EndPanelLeft/Right, FillerPanel, CornerBlindPanel, CornerPost | all 4 (ABS) |
| SideLeft, SideRight, Divider | `right` only (= the front edge) |
| Bottom, Top, Shelf, ApplianceSupportTop/Bottom | `bottom` only (= the front edge) |
| Glass roles | none |
| Skipped entirely | Back, GlassPane, GolaProfile, GolaAssembly, Plinth, Hardware\*, Drawer\* |

  The confirmation message reads: "Frontet: 4 anë. Anësoret/ndarëset: skaji frontal. Raftet/fundi/tavani: skaji frontal."
- `auto_edge_fronts` (L7523): every Front gets ABS on all 4 edges (material and thickness from the request).
- Batch editor (`set_parts_edge_batch`, L7648): per-side value, `KEEP` (unchanged) or `NONE`. Optional material, thickness and colour. The batch is grouped per cabinet with a single rebuild.
- Staged editor: `apply_part_edges_map` (L7700).

### 5.3 Cut list, nesting and exports
- Cut dims are stored on every group (`cut_length/width/thickness_mm`, sorted).
- `nestable=false` marks hardware, handles, ApplianceVolume and the metal drawer sides.
- The nesting material identity is `{material classification, visual material name, colour, texture}`, plus thickness (`group_material_signature`, L1934).
- **No nesting algorithm, CSV, DXF or PTX writer exists in lines 1–8940.** `cut_list_data` (L13098), `dynamic_parts_for` (L12659), `export_cutlist_csv` (L17103), `export_nesting_csv` (L17277), `export_nesting_dxf` (L17291) and the machine exporters are in Part 2.

### 5.4 Panel labels with barcodes (`export_panel_labels`, L8683)
- Rows = cut-list rows that are nestable and not GolaProfile. One label per physical copy (quantity).
- **Barcode ID:**
  ```
  base = "AJC-" + SHA1("#{project.id}|#{row.position}|#{row.cabinet}|#{row.code}")[0,12].upcase
  id   = base + "-C%02d" % copy
  ```
  Encoded as **Code 128-B** (start 104, checksum = (104 + Σ value·position) mod 103, stop 106; patterns `CODE128_PATTERNS`, L8620). It is drawn as an inline SVG: 34 px high, 1.35 px per module, quiet zone 10 modules.
- Label content:
  - project name, `P{pos}-{code}-{copy}/{qty}`, part name
  - `L × W × T mm`
  - barcode + text
  - material/decor, SketchUp material + colour chip
  - edge material and thickness
  - ops list
  - an edge diagram (T/L/R/B, `—` = none) with the grain direction
  - footer with cabinet, position, code and copy
- Layout: HTML A4 (7 mm margin), 2-column grid. Saved through a dialog (`save_panel`, P2), then opened in the browser. The message mentions a `BARCODE_MAP.csv` in the machine package **(P2)**.

---

## 6. Other features in range

### 6.1 Component Finder integration (external `::ArmendiCabinetStudioPro::IntegrationBridge`, `::ArmendComponentFinder`)
- Catalog and GOLA indexes can be replaced by the finder (`finder_catalog_index`, `finder_gola_index`).
- **Virtual paths** `ajcabinet://<source>/<code>` resolve back to AJ JSON. Real SKP components are inserted as-is and adopted (source `component_finder`).
- Resizing a real component uses `::ArmendJetishi::RedaktoKomponenten.apply_dims(inst, D/10, W/10, H/10, panel/10, plinth/10, false, {force_standard_panel_thickness, preserve_hardware_size, feet_cm, smart_anchor:'min'})`, in **cm** (L5902).
- Part roles are inferred from names, or from `RK_PART.smart_role` (`component_finder_role_for_entity`, L5762):
  - leg → HardwareFoot
  - hinge, handle, runner, Blum, Hettich… → Hardware
  - fridge, oven, dishwasher… → ApplianceVolume
  - sokll/cokll → Plinth
  - derë/door → Front
  - sirtar → Drawer
  - raft → Shelf
  - shpin/hdf → Back
  - ansor + majtas/djathtas → SideLeft/SideRight
  - fund → Bottom
  - tavan → Top
  - travers → Stretcher
  - otherwise Panel
- Part edits scale the sub-components so their sorted axes match the target L/W/T (`scale_component_finder_part!`, L5940). The originals are kept in `cf_original_*` for reset.

### 6.2 Reference SKP masters (`build_reference_master_definition`, L4490)
Pipeline:
1. Load the SKP (SHA-256 must match).
2. Explode it into a new definition.
3. Width adaptation (`base_300`) or fridge GOLA mirror-to-left (`fridge_177`, mirror about W/2).
4. Axis canonicalisation (`canonicalize_reference_master_axes!`): swap XY if the legacy fit is better by more than 5 mm.
5. Panel thickness.
6. Repaint GOLA with the finish, except on the exact master without an explicit finish.
7. Front +15 mm Z extension.
8. All non-GOLA/glass/hardware parts painted white.
9. Shelves, fridge/column stacks, back, accessories, hardware.
10. Attributes `geometry_source='USER_REFERENCE_SKP_MASTER'` and `gola_mount_mode` `INSET_NOTCH_REFERENCE` or `FRIDGE_EXTERNAL_SIDE_REFERENCE`.

### 6.3 Wardrobe masters (`build_wardrobe_reference_definition`, L3403)
- For templates with `reference_wardrobe_code`, the SKP master is loaded (SHA-256 checked) and exploded **without scaling**. The real dims are taken from the bounds.
- Leaf solids larger than 20 × 15 mm become parts `"{code}-P001…"`. The role is inferred:
  - glass by name or material
  - black aluminium → stile/rail (by aspect ratio)
  - der/front → Front
  - fiok/sirtar → Drawer
  - raft → Shelf
  - shpin → Back
  - varr/rail → HardwareRail
  - middle dimension < 50 → Hardware
  - thin along Z → Shelf
  - thin along Y and > 300 tall → Front
  - else Panel
- The list is stored in `wardrobe_parts_json`.

### 6.4 AVENTOS
- Templates `AV-HF/HK/HKI/HKS/HKXS/HL/HS-<W>-<H>` and `KPRO-GARAGE` [data].
- Metadata engine (L7893): definition attributes `aventos_*`. For HF, the two lowest fronts are tagged `opening_system 'AVENTOS HF top'`, `opening_mode 'BI_FOLD_LINKED'`, group `AVENTOS_HF_PAIR_1`, `pair_role LOWER_FRONT/UPPER_FRONT`.
- Default mechanism through the template `hardware_config.mechanisms` (e.g. `BLUM-AVENTOS-HF` qty 1).

### 6.5 Corners (template families) [data]
`CORNER-*`, `CRN-*`, `KPRO` corner and `WALL` corner templates use the corner roles listed in §2.2, with `spec.corner`. Examples:
- Blind PRO / Blind link: post 70, active front = half width, "lajsnë lidhëse" 120 × 18.
- L 90° with 2 doors (805 × 805, arm 520).
- L folding door (756 × 756, arm 460).
- Wall L folding 180° (600–800, arm 330).

There is no corner-specific Ruby logic in this half, apart from the thickness anchors and auto edges (CornerBlindPanel and CornerPost get 4-edge banding).

### 6.6 Production material roles (`apply_role_materials`, L8477)
- Each cut-list part is mapped by `material_role_for` (L8449) to profile, glass, hardware, back, plinth, filler, front, worktop or body. Appliance supports are body.
- The request values (body/front/back/plinth/filler/worktop: material, decor, thickness) are written as part overrides. Profile and hardware are skipped, and so are non-nestable parts except the plinth.
- The current SketchUp look is preserved as `visual_material` / `visual_color`.
- Also stores `production_material_mode` and `production_material_machine`.
- `apply_role_materials_to_project` (L8540) applies this to every cabinet, saves the global defaults, and auto-links machine materials in real mode **(P2)**.
- `apply_material` (L8381) is a quick paint by scope (all, front, back, body), persisted as overrides. With GOLA finish = FRONT the profile is also repainted.

### 6.7 Misc
- `set_front_visibility` stores `fronts_visible`.
- `duplicate_cabinet` places the copy +100 mm in X and **shares the definition**.
- `arrange_linear` uses a 20 mm gap.
- `insert_reference_cabinet` places a raw reference SKP.
- Project new/delete asks for confirmation and erases all AJ cabinets plus the role profiles.

---

## 7. Port notes — feature checklist

| ID | Feature |
|---|---|
| CAB-001 | Canonical axes X = W, Y = D (front at −Y), Z = H; mm everywhere |
| CAB-002 | Load catalog_index / gola_index; template cache (≤80); virtual `ajcabinet://source/code` paths |
| CAB-003 | Template JSON loader (spec, base_dims, boxes v/dv, parts d, hardware, warnings, hardware_config, aventos) |
| CAB-004 | Vertex stretch `P' = P + dv.w·Δw + dv.h·Δh + dv.d·Δd` (§4.1) |
| CAB-005 | Cut-size interpolation via `d` derivatives, min 0.1 (§4.2) |
| CAB-006 | Box → solid with 6 faces (FACE_IDS order); part attributes (code, role, cut dims sorted, edge_json, grain) |
| CAB-007 | Industrial default classification (body melamine, front MDF, back HDF, glass frame alu black, pane alpha 0.45, white visual) |
| CAB-008 | Part overrides: L/W/T scaling to the target cut dims, material/decor/grain/notes, visual material/colour, edge, ops |
| CAB-009 | Persisted meta keys merged on every rebuild; blank values do not erase |
| CAB-010 | Rebuild-and-swap edit model keeping the transform and floor Z |
| CAB-011 | Body panel thickness change with outer size locked (standard rules, §3.4) |
| CAB-012 | GOLA anchor-based thickness engine (tolerance max(2.6, 0.18·t0)) |
| CAB-013 | Back panel external vs groove (g default 8, clamped to t−2; inset default 8), BACK_GROOVE ops on sides/bottom/top |
| CAB-014 | Dynamic shelves 0–20, real inner width, clearance 1, centred equal pitch, codes AJ-SHELF-nn |
| CAB-015 | Legs Ø48 (4 or 6 when W>1000), margin formulas, height ≤ 300 |
| CAB-016 | Plinth (only with legs), setback 60, t 18 (3–40), height ≤ leg |
| CAB-017 | Fillers L/R/both: t 18, depth D+20, y −20, to-floor option, GOLA outer-edge alignment |
| CAB-018 | Handle library H01–H50, finishes, config resolution (side/top/side offsets, rotation snap) |
| CAB-019 | Handle auto orientation/position, outside-face detection, per-style geometry, min projection |
| CAB-020 | Handle BOM row and HANDLE_DRILL op (drill spacing) |
| CAB-021 | Hinge count by height (≤900:2, ≤1500:3, ≤2200:4, else 5) |
| CAB-022 | Hinge positions (preset top/bottom offsets, default 100, even spacing), cup r ≥ 17.5, edge 4.5, depth 12.5, mounting plate 4×40×24 |
| CAB-023 | Drawer runner placeholders and drawer-system BOM |
| CAB-024 | Mechanisms with dimension validation; AVENTOS HF placeholder geometry and fold links |
| CAB-025 | AVENTOS HF front pairing metadata |
| CAB-026 | Standard drawer stack editor (≤12 rows, one AUTO row, reveals, gap 3, overflow check) |
| CAB-027 | GOLA drawer editor (per-row gola_above, upper/central visible gaps 30, notch plan shared by profiles and sides) |
| CAB-028 | Drawer box generator: wood box vs metal bottom-only; deductions 42/20; nominal depth rules |
| CAB-029 | Front editor: resize with anchors, inset, round/chamfer corners, FRONT_CONTOUR op |
| CAB-030 | Door-gap engine (single/double/split, top/bottom, 0.1 mm verification) |
| CAB-031 | Fridge front stack (fixed bottom/middle, AUTO top ≥ 80) |
| CAB-032 | Oven/microwave column stack (lower front, appliance heights, AUTO top ≥ 100, canonical top reference) |
| CAB-033 | Hidden ApplianceVolume placeholders for editor parity |
| CAB-034 | GOLA payload loader (legacy axes, rotation `a`, proportional scaling) |
| CAB-035 | GOLA profile systems (13 families), GOLA_TECH sections, finishes (ANOD/BLACK/GOLD/ANTH/WHITE/CHAMP/FRONT) |
| CAB-036 | Horizontal GOLA notches (upper anchored at top, central centred) |
| CAB-037 | Notched side panel contour with rounded corners and overlap merge |
| CAB-038 | Structural setback of top rails/stretchers out of the notch depth |
| CAB-039 | GOLA front layout (±15 around central centres, top front H−30) |
| CAB-040 | Profile cross-section generators (C upper/central, L, L_DOUBLE, vertical) extruded W−4 from y=2, one assembly component |
| CAB-041 | Vertical GOLA: side select/mirror, fridge external profile, front widths |
| CAB-042 | Vertical GOLA options: side recess 18/18, profile width 12–150, lateral inset, front auto/manual width and reveals |
| CAB-043 | GOLA disabled mode: proportional front redistribution with 2 mm gaps |
| CAB-044 | GOLA appliance parity with the standard source template (code suffix / geometry match) |
| CAB-045 | Reference SKP masters base_300 / fridge_177 (SHA-256, width adaptation, front +15) — optional for the port |
| CAB-046 | Wardrobe SKP masters WR-01…07, KMXH40 (no scaling, heuristic part roles) — optional or replace with templates |
| CAB-047 | Role material profile (body/front/back/plinth/filler/worktop), project vs global storage, basic/real mode |
| CAB-048 | Apply role materials per cabinet / project, preserving visual materials |
| CAB-049 | Quick material apply by scope; GOLA/handle "FRONT" finish follows the front material |
| CAB-050 | Auto edge rules per role (fronts 4 sides, sides `right`, horizontals `bottom`) |
| CAB-051 | Edge editors: single part, batch (KEEP/NONE), staged map |
| CAB-052 | Panel labels with Code-128B, deterministic SHA1 IDs per copy |
| CAB-053 | Project record (PRJ id, name, client, order_no), new/delete project |
| CAB-054 | Cabinet list summary payload (§2.8) |
| CAB-055 | Placement: interactive pick (bottom on point) and auto-linear (+50 mm gap) |
| CAB-056 | Cabinet transforms: move global/local, rotate Z, mirror X/Y, place on floor, duplicate +100, arrange linear (gap 20) |
| CAB-057 | Front visibility toggle (open interior) |
| CAB-058 | Hardware config schema (hinges per front, drawer, mechanisms) plus template default config |
| CAB-059 | Machine export profile registry (31 entries, compat classes) — exporters in Part 2 |
| CAB-060 | Component Finder bridge (external SKP components, smart resize in cm, role inference, reset to originals) — optional |
| CAB-061 | User material library folders JSON, default 10 colours, file-URI previews |
| CAB-062 | Nesting identity = classification + visual name + colour + texture + thickness |

---

## 8. Suspected bugs and quirks to *not* port blindly

1. **`delete_cabinet` (L5702)** calls `reapply_role_texture_materials(new_inst)`, but `new_inst` is undefined. This raises a NameError after `inst.erase!` inside an open operation.
2. **Bounding box Y/Z mix-ups.** SketchUp `bounds.height` is the Y extent:
   - In `apply_front_editor_geometry!` (L1706), `current_h = bb.height` is the front thickness, so an override that sets only the width would collapse the front height to about 18 mm.
   - In `handle_auto_orientation` (L2254), "vertical" can never be auto-detected.
   - In `append_hardware_systems` (L8051) and `hardware_rows_for` (L8216), `door_h` is the thickness, so the side-hinge count is always 2.
   - A port should use the Z extent for height.
3. The hinge cup cylinder starts at `front.min.y + 1` (the **outer** face for fronts at −Y) instead of the inner face. This is visual only.
4. The attribute `gola_central_front_overlap_mm = 15` does not match the real overlap (73−30)/2 = 21.5 for the default profile.
5. Template shelves sit with their *bottom* face at the pitch, while dynamic shelves are *centred* at the pitch. Positions shift by t/2 once `shelf_count` is edited.
6. In `hinge positions`, count = 1 still yields 2 positions (the `count <= 2` branch).
7. The template `spec.back_inset_mm` (10) differs from the runtime default inset (8). The runtime value wins.
8. End-panel boxes in island templates span z 0…H+leg instead of −leg…H. Verify this against the intended design.
