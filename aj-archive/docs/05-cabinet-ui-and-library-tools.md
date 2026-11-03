# 05 — Cabinet UI dialogs and Library Studio tools

Scope: the HTML/JS front-ends of **AJ Cabinet Studio PRO** (`source/modules/armendi_cabinet_studio_pro/`) and the
bundled **Library Studio** vendor tools (Component Finder, Redakto Komponenten, Room Builder Pro v3, Armendi Offer Pro),
plus the licensing/settings mechanisms. Written for a re-implementation as a web app and a Windows app.

Paths below are relative to `source/modules/armendi_cabinet_studio_pro/` unless stated otherwise.
Line numbers ("~L123") are approximate and refer to the file named in that section.

## 0. Conventions used by every dialog

| Topic | Rule |
|---|---|
| Host | Every dialog is a SketchUp `UI::HtmlDialog`. JS calls Ruby with `sketchup.<callback>(arg)`. `arg` is almost always a **JSON string** (`JSON.stringify({...})`). A few callbacks take a bare string/number (e.g. `moduleRotate(90)`, `openRoleMaterialFinder('body')`). |
| Replies | Ruby pushes data back with `execute_script("window.<NS>.<fn>(<json>)")`. Each dialog has one JS namespace: `AJ` (main), `AJQuick`, `AJModule`, `AJPart`, `AJMat`, `SD` (standard drawers), `GD` (GOLA drawers). |
| Boot | On `DOMContentLoaded` each page calls a boot callback (`boot`, `bootQuick`, `bootModule`, `bootPartQuick`, `bootMaterialEditor`, `bootStandardDrawer`, `bootGolaDrawer`). Ruby answers with `window.<NS>.boot(payload)`. |
| Units | All cabinet dialogs use **millimetres**. Angles are in degrees. Redakto Komponenten is the exception: cm for root dimensions, mm for part edits. |
| Identity | A cabinet is addressed by `pid` (its SketchUp `persistent_id`). A panel inside a cabinet is addressed by its `code` (attribute `AJ_CABINET_PART.code`). |
| Errors | `AJ.error(msg)` sets the status bar and shows `alert()`. Sub-editors write to a `#status` box instead; `fail(msg)` replaces the content with an error card. |
| Language | The UI is Albanian. Labels are quoted here with an English gloss in parentheses. |
| Shared chrome | Every page injects the same "AJ design system" script. It adds a footer with an idle marquee (author credit and contact) and a "busy" activity bar. Any click, double-click or change shows the control's label for about 1 s. This is cosmetic only. |
| Keyboard | No cabinet dialog binds keyboard shortcuts. The only keyboard handling in the whole suite: Esc in the CF paint tool, and Ctrl+Z/Y and Delete in Redakto Komponenten. |

---

## 1. AJ Cabinet dialogs (`aj_cabinet/ui/`)

### 1.1 Dialog inventory

All of these are created in `aj_cabinet/main.rb`.

| HTML | Title | Default size (min) | Pref key | JS NS | Opened by |
|---|---|---|---|---|---|
| `index.html` | AJ Cabinet Production System — SketchUp | 1420×860 (1100×700) | `AJCabinetProductionSystemFull_v560` | `AJ` | toolbar/menu (main entry) |
| `quick_editor.html` | AJ Cabinet — Korpusi i zgjedhur (the selected cabinet) | 620×760 (520×620) | `AJCabinetQuickEditor_v560` | `AJQuick` | automatically when a cabinet is selected in the model |
| `module_editor.html` | AJ Cabinet — `<module name>` | per kind: hardware 860×760, edge 900×760, column 820×760, materials 650×560, others 620×650 (500×420) | `AJCabinetModule_v560_<kind>` (column: own key) | `AJModule` | `sketchup.openModuleEditor(kind)` / `openQuickModule(kind)` |
| `part_quick_editor.html` | AJ Cabinet — Paneli / fronti (panel / front) | 610×760 (520×600) | `AJCabinetPartQuick` | `AJPart` | automatically when a single panel inside a cabinet is selected |
| `material_editor.html` | AJ Cabinet — Material Editor PRO | 1240×820 (900×620) | `AJCabinetMaterialEditorPRO` | `AJMat` | module kind `materials` |
| `drawer_standard_editor.html` | AJ Cabinet — Edito sirtarët STANDARD PRO (edit standard drawers) | 1080×820 (840×…) | `AJCabinetStandardDrawerEditor_v56106` | `SD` | `openStandardDrawerEditor()` |
| `drawer_gola_editor.html` | AJ Cabinet — Edito sirtarët GOLA PRO (edit GOLA drawers) | 1040×800 (820×650) | `AJCabinetGolaDrawerEditor_v573` | `GD` | `openGolaDrawerEditor()` |

Other dialogs in the same folder (not covered here): `front_editor`, `door_editor_pro`, `cnc_front_editor`,
`corner_cabinet_editor_pro`, `custom_cabinet_part_editor_pro`, `machine_export`, `under_stairs_studio_pro`.
They appear only as launch targets in the tables below.

### 1.2 Selection sync (model → UI)

- An `AJSelectionObserver` is installed on every new or opened model through an `AppObserver`.
- All four selection events are **debounced by 60 ms** with a ticket counter, because SketchUp fires 2–4 events per click. The handler is `sync_selection_to_ui` (~L12376).
- What the handler does:
  1. It calls `window.AJ.selectFromSketchup({pid, part_code, part_role, part_name})`. If nothing AJ-related is selected, `pid` is `null`.
  2. It then opens a sub-editor 120 ms later:
     - Selection is a **panel inside a cabinet** → the part quick editor (`part_quick_editor`).
     - Selection is a **cabinet instance** → the quick editor (`quick_editor`).
- On the JS side, `selectFromSketchup`:
  - Sets `AJ.selectedPid` and fills the parametric editor.
  - If a part was picked: switches to the KORPUSET tab, loads the parts list and pre-selects that part. It also sets that part as the hardware target.
- Port: this is the "selection drives the inspector" behaviour. A web or Windows app needs the same two-level inspector: cabinet-level and part-level.

### 1.3 Main dialog `index.html` (namespace `AJ`)

#### 1.3.1 Header toolbar

| Button | Action |
|---|---|
| Projekt i ri (new project) | `sketchup.newProject()` |
| Hap (open) | switches to the PROJEKTI tab |
| Ruaj (save) | `AJ.saveProject()` → `saveProject({name, client, order_no})` |
| Kthe / Ribëj (undo / redo) | `sketchup.undo()` / `sketchup.redo()` (the host undo stack) |
| Kopje rezervë (backup) | `exportProjectJson()` |
| Rikthe kopjen (restore backup) | `importProjectJson()` |

`#statusTop` and `#footerStatus` both mirror `AJ.status(msg)`.

#### 1.3.2 Tabs (`nav#tabs`, `button.tab[data-tab]` → `section#page-<tab>`)

`activateTab(tab)` toggles the `.active` class on the tab and its page. Two tabs trigger loading:

- Opening `cutlist` or `nesting` loads the cut list (`getCutList`) the first time. Later visits re-render, and `nesting` also re-runs the optimiser without forcing it.
- Opening `builder` with a cabinet selected reloads its parts (`getCabinetParts`).

| Tab id | Label (gloss) | Purpose |
|---|---|---|
| project | PROJEKTI (project) | project metadata and the list of cabinets |
| catalog | KATALOGU N+ (catalogue) | browse the standard and GOLA catalogues, preview, insert |
| builder | KORPUSET (cabinets) | parametric editor for the selected cabinet, plus its parts and edge banding |
| design | DIZAJNI 3D (3D design) | camera views and whole-project layout commands |
| materials | MATERIALET (materials) | user decor library, mapping, production classification, machine material names |
| hardware | PAJISJET INDUSTRIALE (industrial hardware) | hinge, drawer-system and mechanism catalogue |
| cutlist | LISTA E PRERJEVE / BOM (cut list / BOM) | cut list, requirements, exports |
| nesting | OPTIMIZIMI I PLLAKAVE (sheet optimisation) | client-side nesting engine and manual nesting |
| offers | OFERTAT (offers) | simple built-in offer (not Offer Pro) |
| components | KOMPONENTËT SKETCHUP (SketchUp components) | list of cabinets with "save as .SKP" |
| reports | RAPORTET / CNC (reports / CNC) | report and export launch pad |
| layout | LAYOUT INDUSTRIAL | LayOut production-set generator |

#### 1.3.3 PROJEKTI

- **Fields:**
  - `projectName` — Emri i projektit (project name)
  - `projectClient` — Klienti (client)
  - `projectOrder` — Nr. porosisë (order no.)
  - `projectId` — read-only
- **Buttons:**
  - Ruaj të dhënat (save data) → `saveProject`
  - Fshi projektin (delete project) → `deleteProject()`
- **Stats:**
  - `sCab` — number of cabinets
  - `sParts` — sum of `parts`
  - `sWidth` — sum of cabinet widths, labelled "mm shtrirje" (mm run length)
- **Table** `#projectCabinets` columns: Poz. (position), Tipi (type), Emri (name), G × L × Th (W × H × D), Materiali / Dekori (material / decor), Pjesë (parts), Veprime (actions).
  - The material cell also shows a GOLA badge (profile system and finish) or a handle badge.
  - The parts cell shows "N edit" when part overrides exist.
  - Clicking a row runs `chooseCabinet(pid)`: it selects the cabinet in the model and zooms to it (`selectCabinet({pid})`).
  - Row buttons: Redakto (edit; opens KORPUSET) and Fshi (delete) → `deleteCabinet({pid})`.

#### 1.3.4 KATALOGU (catalogue)

**Workflow:** search or filter → single click opens a preview → edit the insert parameters → **Vendos direkt në SketchUp** (place directly) starts the placement tool. A **double-click** on a row inserts automatically in a line instead.

- **Filters:**
  - `catalogSearch` (placeholder "Kërko kod, emër, kategori…" = search code, name, category) matches by substring on `code name category description type`, lower-cased.
  - `catalogCategory` lists the distinct `category` values of the current library.
  - Library toggle: `#libCatalogBtn` (KORPUSE STANDARDE, standard cabinets) / `#libGolaBtn` (GOLA). After boot these show the counts, e.g. "N STANDARD".
  - ↻ Rifresko nga Component Finder (refresh from Component Finder) → `refreshFinderDatabase()`. Ruby replies with `refreshLibraryData({catalog, gola})`.
- **Table** `#catalogRows` columns: Kodi (code), Kategoria (category), Korpusi (cabinet), Tipi parametrik (parametric type), Përshkrimi (description).
  - Only the first **500** matches render, with a hint row below.
  - The count badge `#catalogCountBadge` shows the full match count.
- **Selecting a template** (`selectTemplate(code)`):
  1. Fills `insertW/H/D` from the item's `w/h/d`.
  2. Resets decor, system and series.
  3. Base-type heuristics: if the category matches `/baz|sirtar|frigorifer|banjo|komod/` (base, drawer, fridge, bathroom, dresser), it sets legs to 100 and plinth to on. Otherwise legs are 0 and there is no plinth.
  4. Calls `loadTemplate({code, source})`.
  5. Ruby answers with `receiveTemplate(payload)`, which fills the spec and handle/GOLA settings and draws the preview.
- **Preview** (`#catalogPreview`, an SVG of 560×380). Mode buttons: Izometrike (isometric), Ballore (front), Anësore (side).
  - The payload is either `boxes[{v:[8 pts], color, role, code}]` or parts `p[{r:role, c:code, n:name, o:origin[3], s:size[3], t:translate[3], a:angle°, m:[r,g,b]}]`.
  - Each part becomes an axis-aligned box, rotated by `a` about Z, then translated.
  - Projection:
    - iso: `[(y−x)·0.866, z−(x+y)·0.5, depth=x+y+0.05z]`
    - front: `[y, z]`
    - side: `[x, z]`
  - The six faces are shaded with fixed factors (0.92, 1.05, 0.85, 0.78, 0.72, 0.88). They are sorted by mean depth (painter's algorithm) and drawn as polygons with a `<title>` tooltip of role and code.
  - **Live GOLA preview.** Changing finish, GOLA on/off, profile system or vertical side re-draws immediately:
    - Horizontal GOLA: notch zones come from the `GolaProfile *-WEB` parts and `aux.gola_technical`. Shelves are set back by the notch depth. Fronts are re-split between notch centres with ±15 mm.
    - Vertical GOLA: the profile and front are mirrored to the chosen side. Fridge columns get a full-width front with a 2 mm reveal.
    - GOLA finish colours: ANOD #AEB3B6, BLACK #202124, GOLD #C8A85A, ANTH #4B5055, WHITE #F0F0ED, CHAMP #C8B18C, FRONT = the front colour.
- **Insert parameters.** Each label → id → default → effect:

| Label (gloss) | id | Default | Notes |
|---|---|---|---|
| Gjerësi / Lartësi / Thellësi mm (width / height / depth) | insertW / insertH / insertD | from the template | outer dimensions |
| Trashësia konstruktive e panelit (structural panel thickness) | insertPanelThickness (+ insertPanelThicknessCustom) | 18 (16/18/19/22/custom; custom range 6–60, step 0.1) | rebuilds structural panels; outer size stays the same |
| Materiali i korpusit (body material) | insertMaterial | "Sipas modelit" (as model) | |
| Dekori (decor) | insertDecor | "" | free text |
| Sistemi / Seria (system / series) | insertSystem / insertSeries | "" | "ruhet saktë siç zgjidhet" (stored exactly as chosen) |
| Ngjyra / finiši i GOLA-s (GOLA colour / finish) | insertProfileFinish | ANOD | ANOD, BLACK, GOLD, ANTH, WHITE, CHAMP, FRONT |
| GOLA card (GOLA library only) | insertGolaEnabled (Aktive/Pa GOLA = active / none), insertGolaSystem (`AJ_STANDARD_CLEAN`), insertGolaSide (auto/left/right), read-only gaps Upper 30 / Central 30 / vertical spacer 30, front overlap 15, insertGolaPlacement (read-only) | | Two buttons insert reference cabinets: `insertReferenceCabinet({kind:'base_300'})` and `{kind:'fridge_177'}` |
| Dorezat (handles; standard library only) | insertHandleEnabled (false), insertHandleModel (from `aux.handle_models`, default H03), insertHandleFinish (INOX) | | |
| Ana e dorezës (handle side) | insertHandlePosition | auto | auto (by opening side) / left / right / center; the offset label text changes with the choice |
| Nga lart (from top) | insertHandleTopOffset | 45 mm (0–2000) | |
| Nga ana (from side) | insertHandleOffset | 45 mm | |
| Gjatësia e dorezës (handle length) | insertHandleCustomLength | 0 | 0 = model length |
| Rrotullimi (rotation) | insertHandleRotation | 0 | read-only; buttons −90/0/+90/180; snaps to 0/90/180/270 |
| Këmbët (legs) | insertLegHeight | 0 or 100 | 0 / 100 / 150; also sent as `plinth_height_mm` |
| Coklla / Plinth | insertPlinthEnabled | heuristic | |
| Setback coklle (plinth setback) | insertPlinthSetback | 60 | |
| Materiali coklles (plinth material) | insertPlinthMaterial | PVC | PVC, Iverpllak melamin (melamine chipboard), MDF, Melamin, Melamine, Aluminium |
| Trashësia coklles (plinth thickness) | insertPlinthThickness | 18 (3–40) | |
| Panel anësor / veshje (side filler panel) | insertFillerSide | none | none / left / right / both |
| Filler thickness / depth / to floor | insertFillerThickness 18 / insertFillerDepth 0 (= auto) / insertFillerToFloor (checkbox) | | |

- **Insert payload** (`currentInsertPayload()`), sent by `insertCabinet(JSON)` and `insertCabinetAuto(JSON)`:

```json
{"code":"…","source":"catalog|gola","width":600,"height":720,"depth":560,"panel_thickness_mm":18,
 "material":"","decor":"","system":"","series":"",
 "handle_enabled":false,"handle_model_code":"H03","handle_finish_code":"INOX","handle_position":"auto","handle_side":"auto",
 "handle_offset_mm":45,"handle_side_offset_mm":45,"handle_top_offset_mm":45,"handle_custom_length_mm":0,"handle_rotation_deg":0,
 "profile_finish_code":"ANOD","profile_finish":"<name>","gola_enabled":true,"gola_profile_system":"AJ_STANDARD_CLEAN",
 "gola_upper_gap_mm":30,"gola_central_gap_mm":30,"gola_vertical_spacer_mm":30,"gola_front_extension_mm":15,
 "gola_placement":"…","gola_orientation":"…","gola_side":"auto","leg_height_mm":100,"plinth_enabled":true,"plinth_height_mm":100,
 "plinth_setback_mm":60,"plinth_thickness_mm":18,"plinth_material":"PVC","filler_side":"none","filler_thickness_mm":18,
 "filler_depth_mm":0,"filler_to_floor":false,"filler_material":"","filler_decor":""}
```

- **Placement behaviour** (Ruby side):
  - `insertCabinet` pushes a `PlacementTool`. An InputPoint follows the mouse. A left click places the definition with its minimum Z on the picked point, selects it and pops the tool. Esc cancels the tool.
  - `insertCabinetAuto` (double-click) adds `linear_gap_mm: 50`. The cabinet is placed with no tool: along global X at Y=0, Z=0, starting at (max X of the existing cabinets) + 50 mm.
- **Component Finder items** (`finder_path`) are placed through the IntegrationBridge. Project role materials are applied afterwards.

#### 1.3.5 KORPUSET (parametric cabinet editor)

**Module launch bar** ("Editor Modular — ndrysho vetëm atë që të duhet" = modular editor, change only what you need). Each button calls `sketchup.openModuleEditor(kind)`, except the two drawer buttons:

| Button (gloss) | kind |
|---|---|
| 📐 Edito dimensionet (edit dimensions) | `dimensions` |
| ＋ Custom Part Editor PRO | `custom_parts` |
| ▱ Front Editor / Generator PRO | `fronts` |
| 🎨 Material Editor PRO | `materials` |
| ✂ Editor Kantimi PRO (edge-banding editor) | `edge` |
| ▭ Edito dorezat (edit handles) | `handles` |
| ▥ Këmbë / Cokëll (legs / plinth) | `legs` |
| ⚙ Mentesha / Sirtarë / Mekanizma (hinges / drawers / mechanisms) | `hardware` |
| ↔ Pozicion / Rotacion (position / rotation) | `transform` |
| ▥ Editor Kolone (column editor) | `column` |
| ━ GOLA | `gola` |
| ▤ Edito sirtarët STANDARD (edit standard drawers) | `openStandardDrawerEditor()` |
| ▤ Edito sirtarët GOLA (edit GOLA drawers) | `openGolaDrawerEditor()` |
| 🏭 Materialet prodhimit (production materials) | `production` |
| ＋ Aksesorë (accessories) | `accessories` |

**Cabinet table** `#builderRows`: Poz., Korpusi, G, L, Th, X, Y, Z. Clicking a row runs `chooseCabinet(pid)`.

**Editor card.** The fields mirror the insert form with an `edit*` prefix: `editW/H/D`, `editPanelThickness(+Custom)`, `editMaterial`, `editDecor`, `editSystem`, `editSeries`, `editProfileFinish`, the GOLA row, the handle card (hidden for GOLA cabinets), legs, plinth and filler. They are filled by `populateCabinetEditor(cabinet)`. Extra controls:

- Material Finder PRO role buttons → `openRoleMaterialFinder(role)`. Roles: body (Korpusi), front (Dera / fronti = door / front), back (Shpina), plinth (Coklla), filler (Panel anësor = side panel), gola, legs (Këmbët). This opens the Component Finder materials dialog in "cabinet context" (see §2).
- **Industrial classification:**
  - `editBodyClass`: Iverpllak melamin (default), Pllakë melamine, Melamine, MDF, Plywood.
  - `editFrontClass`: MDF (default), MDF i veshur (coated MDF), Melamine, Akril (acrylic), Furnir (veneer).
  - `editBackClass`: HDF (default), HDF 3mm, HDF 4mm, …
  - `editBackClassThickness`: 3 / 4 / 8 / 18.
  - "Apliko klasifikimin industrial" (apply industrial classification) → `applyRoleMaterials({pid, body_material, body_decor:'Bardhë'(white), body_thickness_mm:18, front_…, back_…, plinth_…, worktop_*:''/0})`.
- **⬜ Bëje komplet të bardhë** (make it all white): finds the first user material whose name matches `/bardh|white/`. It then sends `applyUserMaterial` for the roles body, front, back, plinth and filler, staggered 120 ms apart.
- **Inline material browser:**
  - `editMatFolder` (folder) and `editMatSearch` (search).
  - `editMatRole`: body, front, back, plinth, filler, gola.
  - Grid `#editMaterialGrid` with a big preview.
  - Mapping buttons H/V and Stretch/Real; scale slider 25–300 % (step 5) and presets 50/100/150/200 %.
  - "Apliko materialin" (apply material) → `applyUserMaterial({pid, role, material_id, orientation, mode, scale})`.
- **Transform:**
  - `editMoveStep` (50 mm, ≥0.1) and `editMoveMode` (global = SketchUp X/Y/Z, local = cabinet axes).
  - Arrow buttons → `moveCabinet({pid, dx, dy, dz, mode})`. Each delta is ±step.
  - Rotate buttons −45, +45, 90, 180, −90, and `editRotateDeg` (45) with "Apliko këndin" (apply angle) → `rotateCabinet({pid, degrees})`.
  - Pasqyro (mirror) → `mirrorCabinet({pid, axis:'x'})`.
  - Në dysheme Z=0 (on the floor) → `placeOnFloor({pid})`.
- **Actions:**
  - Apliko dimensionet (apply dimensions) → `updateCabinet(payload)`. The payload is the insert payload with `pid` and without code/source.
  - Dubliko (duplicate) → `duplicateCabinet`.
  - Fshi (delete; asks for confirmation) → `deleteCabinet`.
  - Hap brendësinë / Mbyll frontet (open interior / close fronts) → `frontVisibility({pid, visible})`.

**Parts / doors / edge banding** ("Pjesët / Dyert / Kantimi", `#partEditorCard`):

- "Rifresko pjesët" (refresh parts) → `getCabinetParts({pid})` → `receiveCabinetParts({rows})`.
  - Row fields: `code, name, role, role_sq, length, width, thickness, material, decor, grain, sketchup_material, sketchup_color, edge{top,bottom,left,right,material,thickness_mm}, overridden`.
  - Auto-selection after load: the pending part, then the first `Front`, then the first row.
- **Fields:**
  - `partLength`, `partWidth`, `partThickness` (mm).
  - `partMaterial`, `partDecor`.
  - `partGrain`: '' (auto) / length / width / locked ("Mos rrotullo" = do not rotate).
  - `edgeTop/Bottom/Left/Right`: None / 0.4mm / 1mm / 2mm / ABS.
  - `edgeMaterial` (placeholder "ABS / PVC / kodi").
  - `edgeThickness` (1 mm, step 0.1).
- **Buttons:**
  - Apliko te pjesa (apply to part) → `updatePart({pid, code, length, width, thickness, material, decor, grain, edge})`.
  - Ruaj vetëm kantet (save edges only) → `setPartEdge({pid, code, edge})`.
  - Rikthe formulën (restore formula) → `resetPart({pid, code})` after a confirm. This reverts the override to the parametric formula.
  - Auto kantim frontet 4 anë (auto-band fronts on 4 sides) → `autoEdgeFronts({pid, material:'ABS', thickness_mm:1})`.
  - Zgjidh pjesën në SketchUp (select the part in SketchUp) → `selectPartInModel({pid, code})`.

#### 1.3.6 DIZAJNI 3D (3D design)

- **Camera:** `viewCommand({command})`, where command is `iso`, `front`, `right`, `back`, `top` or `zoom`.
- **Layout:** "Rreshto korpuset në vijë lineare" (line the cabinets up) → `arrangeLinear()`.
- The open/close fronts, rotate ±90, mirror and floor commands are the same as in KORPUSET.
- `#designList` lists every cabinet: position, name and size, plus the GOLA placement where there is one.

#### 1.3.7 MATERIALET (materials)

- **Import:**
  - "+ Ngarko 1 JPG / PNG" (load one image) → `importUserMaterial()`.
  - "+ Ngarko FOLDER" (load a folder) → `importUserMaterialFolder()`.
  - "Sinkronizo materialet nga SketchUp" (sync materials from SketchUp) → `syncSketchupMaterials({pid})`.
  - Ruby replies with `receiveUserMaterials(rows)`.
- **Decor library:**
  - `userMaterialFolder` (folder; `__ALL__` = all) and `userMaterialSearch` (search). The grid is `#userMaterialGrid`.
  - "Fshi folderin e zgjedhur" (delete the selected folder) → `deleteUserMaterialFolder({folder})`. The folder "Ngjyrat bazë" (base colours) is protected.
  - "Fshi të gjithë folderët" (delete all folders) → `deleteAllUserMaterialFolders()`. The 10 base colours are kept.
  - Per-card delete → `deleteUserMaterial`.
  - Thumbnails load lazily: an IntersectionObserver calls `requestMaterialPreview({id})`, and Ruby answers with `receiveMaterialPreview({id, data|url})`.
- **Material Mapping PRO:**
  - Orientation: ↔ Horizontal / ↕ Vertikal.
  - Scale mode: Stretch / Fit or Real Scale.
  - Scale: slider 25–300 % plus presets 50/75/100/150/200.
  - The state lives in `AJ.materialOrientation`, `AJ.materialMode` and `AJ.materialScale` (clamped to 0.25–3). It is shared with every browser in the dialog. The status shows e.g. "Horizontal • Stretch • 100%".
- **Apply loaded decor per role** (`userMatBody/Front/Back/Plinth/Filler/Gola` + Apliko): `applyUserMaterial({pid (0 = none), role, material_id, orientation, mode, scale, save_project:true, apply_all:true})`. With `apply_all`, the decor becomes the project-wide role decor.
- **Production classification** ("Klasifikimi i materialeve për prodhim"):
  - Roles and thicknesses: body (16/**18**/19/25), front (16/**18**/19/20/22), back (**3**/4/8/18), worktop (Banaku; 12/20/**38**/40).
  - "Apliko klasifikimin" (apply classification) → `applyRoleMaterials({…, production_material_mode, production_machine_id, save_project:true, apply_all:true})`. Ruby answers with `productionMaterialsChanged(d)`, which invalidates the cut list and nesting and reloads the cut list.
- **Integrated database:**
  - Table columns: Prodhuesi (manufacturer), Kodi (code), Emri (name), Dekori (decor), Trashësia (thickness).
  - `materialScope`: all / body / front / back.
  - Apply → `applyMaterial({pid, name, decor, color, scope})`.
- **Machine material names:**
  - `machineMaterialMachine` (default `holzher_cut85`) → `machineMaterialsStatus({machine_id})` → `receiveMachineMaterials({ok, machine_id, materials[{name, thickness_mm, sheet_length_mm, sheet_width_mm}], aliases, message})`.
  - Import a machine's material file or folder → `importMachineMaterialFile` / `importMachineMaterialFolder({machine_id})`.
  - "Lidhe me materialin e zgjedhur" (link to the selected material) → `saveMachineMaterialAlias({machine_id, material, decor, thickness, machine_material})`. The alias key is `material|decor|thickness(2dp)`.

#### 1.3.8 PAJISJET INDUSTRIALE (industrial hardware)

- **Mode buttons:** Mentesha (hinges), Sisteme sirtarësh (drawer systems), Mekanizma (mechanisms).
- **Filters:**
  - `hardwareSearch` (substring).
  - `hardwareManufacturer`, `hardwareCountry`, `hardwareCategory`.
  - Quick-country buttons: Turkey, China, Germany, Austria, Italy, Spain. "Të gjitha" (all) resets the filters.
- **Selecting a row** shows the manufacturer, model, country, preset code and note. It also draws a schematic SVG for the mode (hinge, drawer or lift).
- "Burimi zyrtar" (official source) → `openHardwareSource({mode, preset_code})`. This is disabled when the preset has no `source_url`.
- **Apply controls:**
  - `hardwareSide`: left / right.
  - `hardwareCount`: 0 = auto by height, or 2–6.
  - `hardwareQty`: 1.
  - `hardwareTarget`: read-only; the selected part code.
- **Apply** → `applyHardwareSystem({pid, mode, preset_code, part_code, side, count, quantity})`.
- **Hiq** (remove) → `clearHardwareSystem({pid, mode, part_code})`.

#### 1.3.9 LISTA E PRERJEVE / BOM (cut list / BOM)

- **Load:** `getCutList()` → `receiveCutList(d)`.
  - Rows: `pid, position, cabinet, code, name, role, role_sq, material, decor, category, sketchup_material, sketchup_color, sketchup_texture, length, width, thickness, quantity, edge{…}, edge_m, grain, nestable, production_material_real?, machine_material?`.
  - `totals{cabinets, pieces, lines, area_m2, edge_m, gola_profile_m}`.
  - `edge_summary[{edge, material, thickness_mm, meters}]`.
  - `requirements.totals{panel_pieces, panel_net_area_m2, abs_m, gola_m, legs, handles, hinges, drawer_systems, mechanisms}`.
- **KPI tiles:** `clCab`, `clPieces`, `clLines`, `clArea`, `clEdge`, `clGola`. The requirements card shows 8 mini tiles: panels, ABS, GOLA, legs, handles, hinges, drawers, mechanisms.
- **Filter** `cutFilter` matches on name, code, role, material, decor and SketchUp material/colour.
- **Table columns:** Poz., Pjesa (part), Roli (role), Materiali, Ngjyra SketchUp (SketchUp colour), Gjat./Gjer./Trash. (length / width / thickness), Sasia (qty), Kantet (edges, shown as `T:… B:… L:… R:…`), m, Veprim (action). The "Dimension / Edge" action jumps to the part in KORPUSET.
- **Buttons:**
  - ⚙ GJENERO LISTË + NESTING (generate list + nesting): reload, then switch to nesting and run.
  - Requirements print/CSV → `printRequirementsReport` / `exportRequirementsCsv(lastNestingExport)`.
  - Cut-list PDF → `printCutListReport()`.
  - Summary PDF/CSV → `printSummaryCutListReport()` / `exportSummaryCutListCsv()`.
  - Cut list + nesting print.
  - CSV → `exportCutListCsv()`.
  - 🪚 LISTA PËR SHARRË (list for the saw) → `openMachineExportCenter()`.
  - BOM → `exportBomCsv()`.
  - Edge editor modal.
  - Vendos ABS automatik (apply ABS automatically) → `autoEdgeProject({material:'ABS', thickness_mm:1})`. The rule: fronts get 4 sides; sides, shelves, bottom and top get their exposed edge; the back gets none.
  - Etiketa panelesh (panel labels) → `exportPanelLabels()`.
  - Optimizim GOLA (GOLA optimisation) → `exportGolaOptimizationCsv()`.

**Edge editor modal** (`#edgeEditorModal`): batch edge banding across the whole project.

- Rows: every nestable, non-GOLA part, filtered by search (`edgeEditorSearch`) and material type (`edgeEditorMaterial`).
- Selection: per-row checkboxes, select-all (`edgeEditorAll`), and "Zgjidh të dukshmet" (select visible). The counter reads "N zgjedhura" (N selected).
- Batch selects `edgeBatchTop/Bottom/Left/Right`: KEEP (Mos ndrysho = don't change), None, 0.4mm, 1mm, 2mm, ABS, Custom. Plus `edgeBatchMaterial` (ABS) and `edgeBatchThickness` (1).
- A live panel preview highlights the edges that will be banded.
- Presets: 4 sides at 2 / 1 / 0.4 mm, or clear all.
- "APLIKO TE PJESËT E ZGJEDHURA" (apply to the selected parts) → `setPartsEdgeBatch({items:[{pid, code}], edge})`.

#### 1.3.10 OPTIMIZIMI I PLLAKAVE (nesting; runs entirely in JS)

**Toolbar:**

- ↻ Nga lista e prerjes (from the cut list).
- Sinkronizo SketchUp (sync SketchUp).
- 🏷 Etiketa (labels).
- ⚙ Optimizo (optimise) → `runNesting()`.
- 🖱 Manual: toggles manual mode.
- ↻ Rotullo panelin (rotate the panel).
- ✂ Kantimi PRO (edge banding).
- Exports: CSV → `exportNestingCsv(export)`, DXF Layout → `exportNestingDxf(export)`, print → `printNestingReport(export)`.

**Settings** (label → id → default):

| Label (gloss) | id | Default / options |
|---|---|---|
| 🧲 Smart Snap / Auto Align | smartNestSnap | on |
| Distanca Snap (snap distance) | smartNestSnapDistance | 25 mm (1–100) |
| Tipi fizik i materialit (physical material type) | nestMaterialTypeFilter | all; options carry "N pieces / m²" |
| Dekori / ngjyra brenda tipit (decor / colour within type) | nestMaterialFilter | all |
| Makina (machine, for material naming) | nestMachineMaterialMachine | holzher_cut85 |
| Filtro trashësinë (thickness filter) | nestThicknessFilter | all |
| Grupimi i paneleve (panel grouping) | nestGroup | industrial (same physical finish + thickness) / sketchup / material / decor / thickness |
| Strategjia bazë (base strategy) | nestStrategy | **auto** / bssf / baf / blsf / guillotine |
| Niveli (level) | nestLevel | quick / standard / **advanced** / extreme |
| Objektivi (objective) | nestObjective | **material** (minimum sheets / waste) / balanced / saw |
| Drejtimi i preferuar (preferred direction) | nestPreferred | auto / length / width |
| Renditja e brezave (strip order) | stripSort | wide_first / narrow_first / wide_middle / narrow_middle |
| Detyro PANEL SAW (force panel saw) | panelSawMode | off |
| Format pllake (sheet preset) | sheetPreset | 2800×2070, 2800×1220, 2750×1830, 2440×1220, 2500×1250, 2620×2070, 2650×2070, 2800×1300, 3050×1220, 3050×1300, 3050×1850, 3660×1830, 4100×2070, custom |
| Gjatësia / Gjerësia pllakës (sheet length / width) | sheetW / sheetH | 2800 / 2070 |
| Kerf (saw blade) | kerf | 4 mm |
| Trim L/R/T/B | trimL / trimR / trimT / trimB | 10 mm each |
| Lejo rotacionin 90° (allow 90° rotation) | allowRotate | on |
| Respekto fibrën (respect grain) | grainLock | on |
| Merr formatin nga materiali (take the sheet size from the material) | autoMaterialSheet | on |
| Shfaq ABS mbi panel (show ABS on the panel) | showNestEdges | on |
| Përdor mbetjet (use offcuts) | useOffcuts | off |
| Mbetjet në stok (offcuts in stock) | nestOffcuts (textarea) | lines `WxHxQty`, e.g. `1200x800x2`; split on newline, `;` or `,` |
| Mbetje e dobishme min. (minimum useful offcut) | minRemnant | 150 mm (≥20) |

**Per-material sheet profiles:**

- Stored in `localStorage['AJ_CABINET_SHEET_PROFILES_V1']` as `{key: {w, h, updated_at, label}}`.
- Key forms: `mat:<finishKey>|th:<t|all>`, `type:<type>|th:<t|all>`, `global|th:<t|all>`.
- Buttons: 💾 save for the current filter, remove the current profile, and a per-type matrix "FORMATET SIPAS MATERIALIT" (sizes by material).
- **Sheet size lookup order:**
  1. The machine's real sheet size.
  2. The most specific saved profile.
  3. With `autoMaterialSheet` on: the best-scoring entry in the integrated material DB. Scoring: name match +4, decor +2, thickness within 0.2 +3; it must score ≥ 5 and have sheet dimensions.
  4. Otherwise the manual sheetW/sheetH.

**Material identity** (decides which panels may share a sheet):

- `nestMaterialType(r)` uses regexes on material and category: hdf, mdf, iverpllak (chipboard / melamine / MFC), plywood, compact_hpl, acrylic, pvc. If none match, it falls back by role: back → hdf, front → mdf, carcass roles → iverpllak. Otherwise `other`.
- `nestFinishIdentity(r)`, first match wins:
  1. Machine material.
  2. Canonical material name (role words such as body/side/shelf/front/drawer… stripped from both ends) plus texture path.
  3. Name + colour hex.
  4. Name + decor.
  5. Name.
  6. Colour.
  7. Decor.
- Industrial group key = `[finishIdentity, thickness rounded to 0.01]`.
- Pieces excluded from nesting: `nestable:false`, roles matching `/Gola|Profil/`, and aluminium GOLA material.
- Each part with quantity *q* is expanded into *q* pieces, `{uid:'N<k>', w:length, h:width, label:code, copy, …}`.

**Packing algorithms** (per group):

- **MaxRects** (`packGroupMaxRects`):
  - Free-rectangle list. Each placement takes up the piece plus kerf, then free rectangles are split and contained ones are pruned.
  - Scores: `bssf` = min leftover side, then max; `baf` = leftover area; `blsf` = max leftover side.
  - Each piece goes to the best position across all open sheets. If none fits, a new sheet opens. A piece larger than the sheet goes to `overflow`.
- **Guillotine** (plain or "Pro"): free rectangle chosen by least waste. Split rules: short_axis, long_axis, min_area, max_area.
- **Panel saw** (`packGroupPanelSaw`):
  - Strips (bands) along the sheet length or width. A piece goes into an existing band if it fits across and along; otherwise a new band starts.
  - Band order comes from `stripSort`. Leftover band tails and the area below the last band become free rectangles.
- **Rotation** is allowed only when `allowRotate` is on and the grain text is not "mos rrotullo" (do not rotate). With `grainLock`, any explicit grain except auto/none/"pa drejtim" (no direction) also blocks rotation.
- **AUTO search** (`packGroupMaximum`):
  - It tries sort orders × strategies, plus guillotine split rules, and also the sheet turned 90° (only when the grain is not locked, the direction is auto and W≠H).
  - Panel-saw variants are added for advanced, extreme or the saw objective. Extreme also adds 18 seeded multi-start shuffles (FNV-style hash).
  - Sort orders by level:
    - quick: area, long × bssf
    - standard: + width, height × bssf, baf
    - advanced: + perimeter, short, aspect, same_width, same_height × bssf, baf, blsf
    - extreme: + the `_rev` variants
  - The winner is chosen lexicographically on a score vector:
    - material: `[overflow, sheets, waste, −largestFree, cutLength, fragments, rotations]`
    - balanced: `[overflow, sheets, waste, cutLength, fragments, rotations, −largestFree]`
    - saw: `[overflow, sheets, cutLength, fragments, waste, rotations, −largestFree]`
- **Cut-length estimate:** collect every piece edge that is not on the trim border, group the edges by coordinate, merge the intervals and sum them.
- **Offcuts:** used only when exactly one group is being nested. Pieces are packed into the offcuts first (MaxRects bssf), and the rest go onto new sheets.
- **Remnants:** the largest free rectangle per sheet that is ≥ minRemnant in both directions is reported as reusable.
- **Re-run cache:** results are cached by a JSON signature of the rows and all settings, so they only recompute when something changes.

**Nesting export** (`AJ.lastNestingExport`, sent to the print, CSV and DXF callbacks):

- `placements[]`: `{project_id, cabinet, pid, uid, group_index, group, sheet, cut_order, label, copy, x, y, w, h, rot, rotation_deg, manual_rotation_override, grain_override, mat, material_type, …}`. `cut_order` sorts by y, then x.
- `stock[]`: `{group, material_type, material, decor, sketchup_material, thickness_mm, sheets, standard_sheets, offcuts_used, sheet_w_mm, sheet_h_mm, net_area_m2, stock_area_m2, yield_pct, …}`.
- `remnants[]`, `filters`, `trim`, `kerf`, `panel_saw`.
- `totals{groups, sheets, pieces, overflow, used_area_m2, stock_area_m2, yield_pct, waste_pct, cut_length_m, …}`.

**Stats line:** groups, sheets, pieces, out-of-format count, yield %, waste %, cut length in m, and the algorithm badge. Each group header has a "✎ Emri makinë" (machine name) button that prompts for the machine alias.

**Manual nesting:**

- Requires an existing result. "🖱 Manual ON" adds the class `manualNestOn`.
- Click selects a piece. HTML5 drag-and-drop moves it within a sheet or onto another sheet of the same group.
- **Smart Snap** candidates (within the snap distance):
  - Trim borders.
  - Every other piece's left/right/top/bottom lines.
  - Those lines offset by the kerf (adjacent placement).
- Two-axis snaps are tried before one-axis snaps, nearest first. The first candidate that passes the collision test is taken. The collision test checks the usable area and kerf-inflated overlap.
- Guides are drawn for the snapped X and Y.
- "Rotullo panelin" (rotate panel) rotates the selected piece 90° if the result still fits.
- After every move, the totals and the sheet metadata are recomputed.

#### 1.3.11 OFERTAT (built-in quick offer, separate from Offer Pro)

- **Fields:**
  - `offerNo`, `offerClient` (defaults to the project client).
  - `offerValidity`: "30 ditë" (30 days).
  - `offerNotes`.
- **Positions:**
  - "Vetëm korpuset" (cabinets only) builds lines locally, all at price 0:
    - One line per cabinet ("name — W×H×D mm").
    - Legs: qty `leg_count||4`.
    - Plinth.
    - Filler: qty 2 if both sides.
    - GOLA profile.
  - "IMPORTO KOMPLET PROJEKTIN" (import the whole project) → `getProjectOfferBundle()` → `receiveProjectOfferBundle({items})`.
- **Table:** Poz., Përshkrimi (description), Njësia (unit, default copë = piece), Sasia (qty, step 0.001), Çmimi € (price), Vlera € (value). The cells are editable inline.
- **Totals** (`calcOffer`):
  - `sub = Σ qty·price`
  - `disc = sub·Zbritja%`
  - `base = sub − disc + Transporti € + Montimi €` (transport and installation)
  - `vat = base·TVSH%`, where TVSH (VAT) defaults to **18**
  - `total = base + vat`
  - Currency is hard-coded as €.
- **Callbacks:**
  - `saveOffer(offerData)`, `printOffer(offerData)`, `deleteOffer({id})`.
  - `offerData` = `{id, number, client, validity, notes, discount, transport, installation, vat, items[{name, unit, qty, price}]}`.
  - Saved offers appear as cards (`renderOffers`). Clicking one loads it.

#### 1.3.12 KOMPONENTËT, RAPORTET, LAYOUT

- **KOMPONENTËT** (components): one row per cabinet (code, name, dimensions, source Standard/GOLA). The "Ruaj .SKP" (save .SKP) button → `saveComponentSkp({pid})`.
- **RAPORTET / CNC** (reports / CNC) launch pad:

| Card (gloss) | Callback |
|---|---|
| Lista e prerjeve (cut list) | `exportCutListCsv()` |
| BOM | `exportBomCsv()` |
| Etiketa + barkod (labels + barcode) | `exportPanelLabels()` |
| Montimi (assembly) | `printAssemblyReport()` |
| Prodhimi (production) | `printProductionReport()` |
| Paketimi (packing) | `printPackingReport()` |
| ABS / Kantimi (edge banding) | `printAbsReport()` |
| Furnizimi (procurement) | print/CSV of the requirements |
| Materialet (materials) | `printMaterialReport()` |
| Hardware | `printHardwareReport()` |
| Exploded | `printTechnicalExplodedReport()` |
| Shop Drawing | `printTechnicalShopDrawingReport({format:'A3'\|'A4'})` |
| LayOut set | `generateLayoutProductionSet({format:'A3', pdf:true})`, `openLastLayoutSet()` |
| CNC JSON | `exportCncJson()` |
| CNC operations | `printCncOperationsReport()` |
| Machine Export | `openMachineExportCenter()` |
| DXF 2D | `exportDxfBatch()` |
| GOLA linear | `exportGolaOptimizationCsv()` |
| Projekt JSON (backup) | `exportProjectJson()` |
| Hap databazën (open database) | `openDataFolder()` |

- **LAYOUT INDUSTRIAL:** `layoutFormat` (A4 / **A3** / A2 / A1), `layoutOrientation` (**landscape** / portrait), `layoutPdf` (**true** / false).
  - Generate → `generateLayoutProductionSet({format, orientation, pdf, full:true})`.
  - Also: open the last set, `openLayoutOutputFolder()`.

#### 1.3.13 Modals and pop-ups

- **Material browser modal** `#materialBrowserModal`: same controls as the inline browser (`mbFolder`, `mbSearch`, `mbRole`, mapping, scale). Buttons: Anulo (cancel), Apliko të zgjedhurin (apply selected), Apliko & mbyll (apply and close) → `applyUserMaterial`. It opens when the `editMaterial` select is set to the `__BROWSER__` option.
- **Smart preview pop-over** (`#smartPreview`, 310 px wide):
  - Hovering or focusing certain selects opens a floating list of all options with a live mini preview. The selects are: GOLA system, handle model, GOLA/handle finish, the 4 edge selects and edge material.
  - Preview kinds: colour swatch, edge strip, handle SVG by style (knob, cup, edge_pull/tab, bar), GOLA cross-section (L or C shape, with the upper and central section sizes).
  - Hovering an option previews it; clicking it sets the select and dispatches `change`.
  - The pop-over closes on a mousedown outside it.

#### 1.3.14 Ruby → JS functions of `AJ`

| Function | Payload |
|---|---|
| `bootData(d)` | `{version, catalog{count, items[{code, name, category, type, description, w, h, d, handle_enabled?, handle_model_code?, finder_path?}]}, gola{…}, project{id, name, client, order_no}, cabinets[{pid, position, code, name, cabinet_type, source, width, height, depth, x, y, z, parts, part_override_count, material, decor, system, series, panel_thickness_mm, role_materials, handle_*, gola_*, profile_finish(_code), leg_height_mm, leg_count, plinth_*, filler_*}], offers[], aux{user_materials, handle_models[{code, name, style, diameter_mm}], handle_finish_options, gola_profile_systems[{code, name, upper_key, central_key, upper{section_height_mm, section_depth_mm, shape, machining_radius_mm}, central{…}}], gola_technical, materials, project_role_materials, project_production_materials, project_role_textures}, machine_profiles}` |
| `refreshData(d)` | `{project, cabinets, offers}`; invalidates the cut list and nesting |
| `refreshLibraryData(d)` | `{catalog, gola}` |
| `selectFromSketchup(p)` | `{pid, part_code, part_role, part_name}` |
| `receiveTemplate(p)` | `{source, boxes \| p, gola?, spec{material, decor, system, series, handle{…}}, finder_dims?}` |
| `receiveCabinetParts(d)` | `{rows[]}` |
| `receiveCutList(d)` | see §1.3.9 |
| `receiveUserMaterials(rows)`, `receiveMaterialPreview(p)`, `receiveMachineMaterials(r)` | material library data |
| `productionMaterialsChanged(d)`, `projectDecorChanged(d)` | role material changes; both trigger a cut-list reload |
| `receiveProjectOfferBundle(b)` | `{items[{name, unit, qty, price}]}` |
| `status(msg)`, `error(msg)`, `activateTab(tab)` | UI helpers |

### 1.4 Quick editor `quick_editor.html` (`AJQuick`)

- Opens automatically when a cabinet is selected.
- **Header:**
  - `cabName`.
  - `cabMeta`: code • STANDARD or GOLA.
  - Tiles `dw`, `dh`, `dd`, `dt`: width, height, depth and panel thickness in mm.
- **Launcher grid.** Each tile calls `openQuickModule(kind)`, which opens the matching module editor or specialised dialog:

| Tile | kind | Shown when |
|---|---|---|
| Edito dimensionet (edit dimensions) | dimensions | always |
| Edito ngjyrat (edit colours; Material Editor PRO) | materials | always |
| Door Editor PRO: split 1 door into 2/3/4, vertical or horizontal | doors | always |
| Custom Part Editor PRO: add a panel, batten, shelf or divider | custom_parts | always |
| Corner Cabinet Editor PRO | corner | `is_corner` |
| Editor Kantimi PRO (edge banding) | edge | always |
| Editor Tavan / Fund (top / bottom; "SAFE"). Same engine as the RK structure editor, §3.3 | structure | always |
| Edito dorezat (edit handles) | handles | always |
| Edito këmbët / cokllën (edit legs / plinth) | legs | always |
| Edito mekanizmat (edit mechanisms) | hardware | always |
| Edito sirtarët GOLA (edit GOLA drawers) | gola_drawers | `is_gola_drawer_editable` |
| Edito kolonën (edit column) | column | always |
| Garderoba PRO (wardrobe) | wardrobe | `is_wardrobe` |
| Poziciono / rrotullo (position / rotate) | transform | always |
| Edito GOLA | gola | always |
| Materialet e prodhimit (production materials) | production | always |
| Aksesorë kuzhine (kitchen accessories) | accessories | always |

- Footer: "Editor i plotë" (full editor) → `openFullEditor()`, and "↗ Hap / Mbyll korpusin" (open / close the cabinet) → `toggleQuickCabinet()`.
- Boot payload: `{name, code, source, width, height, depth, panel_thickness_mm, is_wardrobe, is_corner, is_gola_drawer_editable}`.

### 1.5 Module editor `module_editor.html` (`AJModule`)

- One page renders a different form per `d.module` (`render()` switches on `k`). The title becomes "AJ Cabinet — `<name>`".
- `#meta` shows "name • code • W × H × D mm".
- Boot: `bootModule()` → `AJModule.boot(d)`.
- **Every apply targets the cabinet selected when the dialog opened.** Most forms send `applyModuleUpdate(JSON)`, a partial cabinet spec that is merged and then rebuilt.

**`materials`.** No grid here; one button per role → `openRoleMaterialFinder(role)` opens the CF Material Finder in cabinet context.

**`dimensions`:**

| Label (gloss) | id | Default | Notes |
|---|---|---|---|
| Gjerësi / Lartësi / Thellësi mm (width / height / depth) | w / h / dep | current | w and h update the gap preview live |
| Trashësia e panelit (panel thickness) | panelT (+ panelTC custom, 6–60) | current | 16 / 18 / 19 / 22 / custom |
| Numri i rafteve (number of shelves) | shelfCount | current | 0–20 |
| Gap / luft mes dyerve (door gaps; optional) | doorGapEnabled (checkbox) | off | typing in any gap field ticks it |
| Një derë — zbritja totale (one door, total deduction) | doorSingleGap | current | 0–30 mm |
| Dy dyer — gap (two doors, gap) | doorDoubleGap | current | 0–30 mm |
| Split gaps majtas / mes / djathtas (left / centre / right) | doorSplitSideEnabled + doorSplitSide / doorSplitCenter / doorSplitRight | | 0–30 mm each |
| Gap lart / poshtë (top / bottom gap) | doorTopGap / doorBottomGap | | 0–30 mm |
| Montimi i shpinës (back mounting) | backMode | external | external (PA KANAL = no groove; the back covers the outer size) or groove (ME KANAL = in a groove; back = inner opening + 2 × groove depth) |
| Thellësia e kanalit (groove depth) | backGrooveDepth | 8 | 1–30; clamped to ≤ panel thickness − 2; enabled only for groove |
| Futja nga prapa (inset from the back) | backInset | 8 | 0.1–80 |

- **Live preview** (`doorGapLivePreview`):
  - Door width = `(W − side − centre − right)/2`. Door height = `H − topGap − bottomGap`.
  - Validation: every gap must be in 0..30 and W > sum + 60.
  - The `#backCalc` box shows the current back size.
- **Apply** → `applyModuleUpdate({width, height, depth, panel_thickness_mm, shelf_count, door_gap_enabled, door_single_gap_mm, door_double_gap_mm, door_split_side_enabled, door_split_side_mm, door_split_center_mm, door_split_right_mm, door_top_gap_mm, door_bottom_gap_mm, back_mount_mode, back_groove_depth_mm, back_inset_mm})`.

**`edge`** (draft workflow, one rebuild per cabinet):

1. Pick a panel from the list `#edgeRows` (searchable with `edgeSearch`).
2. Set each side: `edgeTop/Bottom/Left/Right` = None or ABS. Also `edgeMaterial` (ABS), `edgeThicknessPreset` (0.4 / 1 / **2** / custom), `edgeThicknessCustom`, and `edgeColor`.
3. The live panel drawing highlights the banded sides (`edgeLine*`).
4. "✓ Ruaj për këtë pjesë + tjetra" (save for this part, go to next) stores a draft in `edgeDrafts[code]` and moves to the next row. The draft count shows in `#edgeDraftCount`.
5. "💾 RUAJE PËR KËTË KORPUS" (save for this cabinet) → `applyModuleEdgeDrafts({items:[{code, edge}]})`. Ruby answers `edgeCommitDone({parts})`.

Other buttons: ABS on all 4 sides, Hiq të gjitha (remove all), Anulo (cancel drafts), Hap / Mbyll (open/close) → `toggleModuleCabinetOpen()`.

**`handles`:**

- Fields:
  - `he`: status.
  - `hm`: model.
  - `hf`: finish.
  - `hs`: side (auto / left / right / center).
  - `ht`: from top.
  - `hso`: from side.
  - `hl`: length (0 = model).
  - `hr`: rotation (0 / 90 / 180 / 270).
- Apply → `applyModuleUpdate({handle_enabled, handle_model_code, handle_finish_code, handle_position, handle_side, handle_top_offset_mm, handle_side_offset_mm, handle_offset_mm, handle_custom_length_mm, handle_rotation_deg})`.

**`legs`:**

- Fields:
  - `leg`: leg height, 0–300, step 5.
  - `legc`: leg count, 0–12.
  - `pe`: plinth on/off.
  - `ph`: plinth height, 0–300.
  - `ps`: setback.
  - `pm`: plinth material.
  - `pt`: plinth thickness.
  - `fs`: filler side.
  - `ft`: filler thickness.
  - `fd`: filler depth (0 = auto).
  - `ff`: filler to floor (Jo / Po = no / yes).
- Apply → `applyModuleUpdate({leg_height_mm, leg_count, plinth_enabled, plinth_height_mm, plinth_setback_mm, plinth_material, plinth_thickness_mm, filler_side, filler_thickness_mm, filler_depth_mm, filler_to_floor})`.
- Colour buttons open the Finder for the `legs` and `plinth` roles.

**`hardware`** ("Editor Mekanizmash PRO" = mechanism editor):

- Family tabs: `hwtH` (hinges), `hwtD` (drawers), `hwtM` (mechanisms).
- Filters: `hwSearch` and `hwMaker`, over a list `#hwList` from `d.hardware_catalog`.
- Selecting a preset shows its info. Ruby checks the preset's width/height/depth limits on apply.
- `hwTarget`: the cabinet or one of its fronts/doors (required for hinges).
- `hwSide`: left / right / top (lift up) / bottom (fold down).
- `hwCount`: auto or 2–6.
- `hwQty`: 1.
- Apply → `applyModuleHardware({mode, preset_code, part_code, side, count, quantity})`. "Apply + next door" advances the target to the next option.
- Remove → `clearModuleHardware({mode, part_code})`.
- Official source → `openModuleHardwareSource`.
- `#hwCurrent` lists the hardware already applied.

**`transform`:**

- `step` (50 mm), `mode` (global / local), `deg` (45).
- Rotate → `moduleRotate(deg)`, with a bare number as argument.
- Move → `moduleMove({dx, dy, dz, mode})`.
- Floor → `moduleFloor()`.
- Mirror → `moduleMirror('x'|'y')`.

**`gola`:**

- Fields:
  - `ge`: status.
  - `gs`: system.
  - `gf`: finish.
  - `gext`: front overlap, default 15.
  - `gside`: vertical side.
  - `gvMode`: standard or recess (side recess plus GOLA).
  - `gsidecut`: cut the side back from the front, default 18 (0–100).
  - `ginset`: GOLA depth inset, default 18 (0–100).
  - `glateral`: lateral inset, 0–150.
  - `gwidth`: custom profile width (0 = standard).
- **Front width AUTO:**
  - `gfrontauto` on → front = `W − leftReveal − rightReveal`. The reveals `gfrontleft` / `gfrontright` default to 2 mm.
  - A manual width `gfrontmanual` greater than 0 overrides that.
  - The result appears in `gfrontresult`.
  - Preset button: 600 → 596 (2+2).
- Apply → `applyModuleGola({gola_enabled, gola_profile_system, gola_front_extension_mm, finish_code, gola_side, gola_vertical_side_recess_enabled, gola_side_front_recess_mm, gola_vertical_profile_inset_mm, gola_vertical_lateral_inset_mm, gola_vertical_profile_width_mm, gola_vertical_front_auto_width, gola_vertical_front_left_reveal_mm, gola_vertical_front_right_reveal_mm, gola_vertical_front_manual_width_mm})`.

**`column`** (tall column editor; the total height is locked):

- **FRIDGE type**, "FRIGO SAFE" rule:
  - `cFridgeBottom` and `cFridgeMiddle` are editable (min 100). `cFridgeTop` is AUTO = `top0 − Δ(bottom + middle)`.
  - Validation: the top door must stay ≥ 80 mm.
  - Live delta text shows in `#columnDelta`.
  - Apply → `applyModuleUpdate({column_fridge_bottom_front_height_mm, column_fridge_middle_front_height_mm, column_lock_total_height:true, column_compensation_mode:'FRIDGE_TOP_FRONT_AUTO', column_adjustment_active:true})`.
- **OVEN / MICROWAVE / OVEN_MICROWAVE / GENERIC types:**
  - Fields: `cLowerFront` (min 80), `cOvenHeight`, `cMicroHeight` (min 100), `cTopRaise` (0–50), and `cTopAuto` (read-only).
  - Validation: the top door must stay ≥ 100 mm.
  - The appliance zones are listed with their bottom–top in mm.
  - Apply → `applyModuleUpdate({column_lower_front_height_mm, column_oven_height_mm, column_microwave_height_mm, column_top_front_raise_mm, column_lock_total_height:true, column_compensation_mode:'TOP_FRONT_AUTO', column_adjustment_active:true})`.

**`production`:**

- `prodBasicMode` and `prodRealMode` are mutually exclusive (turning one on turns the other off).
- `prodMachine`: the machine material DB.
- Per role, a material select and a thickness: `bm`/`bt` (body), `fm`/`ftt` (front), `backm`/`backt` (back). In real mode the options are the machine's materials, carrying their thickness and sheet size.
- Save → `applyModuleRoleClasses({body_material, body_decor, body_thickness_mm, …, production_material_mode:'basic'|'real', production_machine_id, save_project:true, apply_all:true})`.
- Machine aliases: `pmachine`, `pbodyMachine`, `pfrontMachine`, `pbackMachine` → `applyModuleMachineMaterials({machine_id, body_machine_material, front_machine_material, back_machine_material})`.

**`accessories`:**

- **Worktop** (Banaku):
  - `wm`: Compact / HPL / Quartz / Granite / Dekton.
  - `wt`: thickness, 38.
  - `wo`: front overhang, 20.
  - → `addModuleWorktop({material, thickness_mm, front_overhang_mm, decor})`.
- **Wall panel** (Paneli i murit):
  - `bsm`: material, also MDF or Xham (glass).
  - `bsh`: height, 100.
  - `bst`: thickness, 10.
  - → `addModuleBacksplash({material, height_mm, thickness_mm, decor})`.
- **Sink** (Lavapjata):
  - `st` type: Mbi banak (over the worktop), Nën banak (under), Në nivel (flush), Farmhouse, I integruar (integrated).
  - `sw` width 500, `sd` depth 400, `sb` bowl depth 180.
  - → `addModuleSink({sink_type, width_mm, depth_mm, bowl_depth_mm, material:'Inox'})`. This also adds a cut-out machining operation.

### 1.6 Part quick editor `part_quick_editor.html` (`AJPart`)

- Opens automatically when a panel inside a cabinet is selected.
- Boot payload: `{cabinet, is_back, part{name, code, role, role_sq, length, width, thickness, material, decor, grain, edge{…}}, hardware presets}`.

| Section | Controls (default) | Callback |
|---|---|---|
| Dimensionet e pjesës (part dimensions) | `len`, `wid`, `th` (mm; all must be > 0) | ✓ APLIKO / RUAJ (apply / save) → `applyPartQuickDimensions({length, width, thickness})` |
| Material | `material`, `decor`, `grain` ('' = auto / length / width / no_rotate) | part of Save |
| Kantimi / ABS (edge banding per side) | `et`, `eb`, `el`, `er` (None / ABS / PVC / Melamine), `edgeMat` (ABS), `edgeTh` (1, step 0.1); buttons ABS 4 anë (4 sides) / Hiq kantet (remove edges) | RUAJ TË GJITHA (save all) → `savePartQuick({length, width, thickness, material, decor, grain, edge})` |
| Mekanizmi (mechanism) | `hwMode` (hinges / drawers / mechanisms; refills `hwPreset`), `hwSide` (left / right), `hwCount` (auto or 2–6), `hwQty` (1) | `applyPartQuickHardware({mode, preset_code, side, count, quantity})` |
| LED — kanal frezimi (LED milling groove) | `ledWidth` 20, `ledDepth` 8, `ledLength` 0 (= auto), `ledOffset` 20, `ledFace` (brenda = inner face / poshtë = bottom / sipër = top / front) | `addLedGroove({width_mm, depth_mm, length_mm, offset_mm, face})`; adds a CNC operation to the panel |
| Zvogëlo shpinën (shrink the back; only if `is_back`) | `backDL` 4, `backDW` 4 | `shrinkBackQuick({deduct_length_mm, deduct_width_mm})` |
| Footer | "Hap editorin komplet" (open the full editor) | `openFullPartEditor()` |

### 1.7 Material Editor PRO `material_editor.html` (`AJMat`)

- **Layout:** a toolbar, a left folder tree, a role strip, a card grid, and a right preview/apply panel.
- **Toolbar:**
  - ＋ Material → `importMaterialEditorOne()`.
  - 📁 Shto folder (add folder) → `linkMaterialEditorFolder()`. This **links** a folder: it stays live and is not copied.
  - ⬇ Importo kopje (import a copy) → `importMaterialEditorFolder()`. This **copies** the folder.
  - ↻ Rifresko (refresh) → `refreshMaterialEditor()`.
  - Biblioteka globale (global library) → `openGlobalMaterialFinder(role)`.
- **Search** matches on name, code, folder, manufacturer, collection and source. **Sort** is by name A–Z, folder, or source.
- **Folder tree:**
  - "All" plus a per-folder button.
  - Root filtering uses the `__ROOT__:<root>` prefix.
  - Linked folders are listed with a × to unlink → `unlinkMaterialEditorFolder({path})`.
- **Roles:**
  - body (Korpusi: chipboard / melamine)
  - front (Dera / fronti: MDF / decor)
  - back (Shpina: HDF)
  - plinth (Cokëlla: PVC / MDF / melamine)
  - filler (Paneli anësor: filler / cladding)
  - gola (profile / finish)
  - legs (Këmbët)
  - Changing role → `materialEditorRoleChanged(role)`.
- **Cards:** a thumbnail with source badge, and APLIKO (apply) / Preview buttons. Thumbnails are requested in batches → `requestMaterialEditorPreviews({ids})` → `receivePreviews({id: url|null})`. A null shows a placeholder.
- **Preview panel:**
  - Code, folder, source.
  - Orientation H/V and mode Stretch/Real.
  - Scale slider 25–300 % (clamped 0.25–3).
  - `saveProjectVisual` checkbox, checked by default.
  - The big button "Apliko te `<role>`" (apply to role) → `applyMaterialEditor({material_id, role, orientation, mode, scale, save_project})` → `applied()`.
  - `#currentRole` shows the material currently recorded for the role.
- **Physical structure card:**
  - Body: Iverpllak melamin, Pllakë melamine, Melamine/MFC, MDF, Plywood, Compact/HPL; thickness 18.
  - Front: **MDF**, MDF i veshur (coated), Iverpllak, Akril (acrylic), Plywood; 18.
  - Back: **HDF**, HDF 3/4mm, MDF 3mm, Plywood 4mm; 3.
  - Plinth: **PVC**, Iverpllak, MDF, Melamine, Aluminium; 18.
  - Filler: Iverpllak, MDF, Plywood, Compact; 18.
  - Checkboxes: `saveProjectStructure` (checked) and `applyAllStructure` (unchecked).
  - Apply → `applyMaterialStructure({body_material, body_decor (the role's visual material name), body_thickness_mm, …front, back, plinth, filler…, worktop_*})` → `structureApplied()`.
  - `#structureStatus` shows a live summary, e.g. "Korpus=… • Front=… • Shpinë=…".

### 1.8 Standard drawer editor `drawer_standard_editor.html` (`SD`)

- **Model:** a vertical stack of up to **12 fronts**, top to bottom: `{code:'AJSTD-FRONT-<ts>-<rnd>', name, type:'drawer'|'door', height_mm, auto_height}`.
  - Exactly one row may be AUTO. Ticking AUTO on a row clears it on the others.
  - Deleting the AUTO row makes the last row AUTO.
- **Presets** (H = cabinet height, avail = H − top − bottom):
  - `1d`: one AUTO door.
  - `1dr1d`: drawer 140 + AUTO door (min 200).
  - `2dr1d`: drawers 140 and 180 + AUTO door.
  - `3dr`: three equal drawers, `(avail − 2·gap)/3`, the last one AUTO.
- Buttons: + SIRTAR (add drawer, 140), + DERË (add door, 300), BARAZO SIRTARËT (equalise drawers: the remaining height is split evenly over the drawers).
- **Settings:**
  - `gap` (Fuga mes fronteve = gap between fronts) 3, `top` (reveal above) 2, `bottom` (reveal below) 5.
  - `preset`: drawer system from `drawer_catalog`, shown as "manufacturer — model — code".
  - `boxMode`: auto / wood_box / metal_bottom_only.
  - `sideH` 120, `sideT` 16, `bottomT` 16, `nomD` 0 (nominal depth), `widthDed` 42, `depthDed` 20, `frontInset` 35, `bottomOff` 22.
- **Computation:**
  - AUTO height = `H − top − bottom − gap·(n−1) − Σ fixed`, min 10.
  - The preview draws the stack at 390 px height.
- **Apply** → `applyStandardDrawer({config:{enabled:true, rows[], front_gap_mm, top_reveal_mm, bottom_reveal_mm, drawer_box{preset_code, box_mode, drawer_side_height_mm, side_thickness_mm, bottom_thickness_mm, nominal_depth_mm, width_deduction_mm, depth_deduction_mm, front_inset_mm, bottom_offset_from_front_mm}}})`. Ruby rebuilds the cabinet and answers `SD.applied({message})`.
- Reset → `resetStandardDrawer('')` restores the original.

### 1.9 GOLA drawer editor `drawer_gola_editor.html` (`GD`)

- Same row model as §1.8, plus `gola_above` per row (a GOLA channel above that front).
- **Gap per row:**
  - With `gola_above`: row 0 gets `upperGap` (30), other rows get `centralGap` (30).
  - Without it: row 0 gets `topReveal` (2), other rows get `frontGap` (3).
  - The bottom reveal (`bottomReveal`) is 2.
- **Layout:** fronts are placed top-down. AUTO absorbs the remainder (min 10). It reports **overflow** when the stack goes below the bottom reveal, and the apply is then refused with an error.
- **Buttons:**
  - Preset "2 sirtarë + derë poshtë / 2 GOLA" (2 drawers + door below / 2 GOLA): needs at least 3 rows. Row 0 is a drawer with GOLA above, row 1 a drawer, the last row an AUTO door with GOLA above. The first two heights are averaged.
  - Barazo (equalise non-AUTO drawers).
  - Dera e fundit = AUTO (the bottom door is AUTO).
  - GOLA in every row on / off.
  - Rillogarit preview (recalculate).
- **Drawer box:** same fields as standard, except `front_inset_mm` is fixed at 35 and `bottom_offset_from_front_mm` at 22. A hint explains that metal systems (TANDEMBOX / LEGRABOX / MERIVOBOX type) put only the wooden bottom into the cut list and nesting.
- **Apply** → `applyGolaDrawer({config:{enabled, upper_visible_gap_mm, central_visible_gap_mm, front_gap_mm, top_reveal_mm, bottom_reveal_mm, rows[{code, type, height_mm, gola_above, auto_height}], drawer_box{…}}})`. Reset → `resetGolaDrawer`.

---

## 2. Armend Component Finder / Library Studio PRO (`library_studio/vendor/armend_component_finder/`)

The code calls itself version 3.0.0. Update checks compare against the host plugin version. The extension is registered as "Armend Component Finder" and `loader.rb#activate` builds all the managers.

### 2.1 Entry points

- **Toolbar** "Armend Library Studio PRO": Components, Materials, Settings, UPDATE (UPDATE also opens Settings).
- **Menu** Extensions › Armend Component Finder: Open (Dashboard), Components, Materials, Settings, UPDATE Plugin.

| Dialog | Title | Size | HTML |
|---|---|---|---|
| Dashboard (HOME) | ARMENDI LIBRARY STUDIO PRO - HOME | 1180×760 (900×620) | dashboard.html |
| Components | Armend Component Finder | 1120×760 | dialog.html (mode `components`) |
| Materials | Armend Material Finder; retitled "AJ Material Editor — `<role>`" when it has a cabinet context | 1120×760 | dialog.html (mode `materials`) |
| Settings | page heading "UPDATE CENTER PRO" | 760×620, fixed size | settings.html |

- All dialogs are singletons; opening one again brings it to the front.
- `open_materials_dialog(context)` accepts `{source:'aj_cabinet'|'wardrobe_pro', pid, role}`. With a context, Apply sends the texture to the cabinet or wardrobe engine for that role instead of painting the selection.

### 2.2 dialog.html: browser for components and materials

- **Sidebar "DOSJET" (folders):**
  - `#folderSearchInput` filters folders by substring.
  - "📁 Të gjitha (N)" (all) plus one entry per folder path, indented 14 px per level. Folders keep insertion order.
- **Hero buttons:** ☰ Dosjet (toggle folders), ⌕ Kërko (focus search), Refresh.
- **Stat pills:** mode, count, categories, favourites, shown.
- **Quick chips:**
  - Të gjitha (all).
  - Component family by path prefix: Standard (`ajcabinet://catalog/`), GOLA (`ajcabinet://gola/`), External (everything else).
  - Favourites.
  - Më të përdorurat (most used; usage > 0).
  - Të fundit (recent; in the recents list).

| Control | id | Default | Behaviour |
|---|---|---|---|
| Search "Kërko komponentë…" (search components) | searchInput | "" | lower-cased haystack of name, code, manufacturer, category, folder, collection, tags and dimension values; plain `includes` (contiguous substring, not fuzzy) |
| Category | categoryFilter | all | distinct `category`, sorted |
| Smart Collections | collectionFilter | all | `smart_collection` (components) / `collection` (materials) |
| Size | sizeFilter | all | small < 500 KB, medium 500–5000 KB, large > 5000 KB |
| Sort | sortFilter | name | name / usage (descending, then name) / size_desc / size_asc; when the recent filter is on, recents order wins |
| Density | densityFilter | comfortable | compact / comfortable / large card sizes (`html[data-density]`) |
| Theme | themeSelect | midnight | 19 themes (`html[data-theme]`) |
| Language | langSelect | sq | sq / en; includes an SQ↔EN dictionary for folder-name words |
| Add folder / ↻ Skano (rescan) | addComponentFolderBtn / rescan… (material variants too) | | native folder picker, then rescan |
| ℹ️ Info | aboutBtn | | About / License modal |
| APPLY MATERIAL | applyMatBtn | disabled until a card is selected | applies the current Live Lab settings |

- **Library root strips** show one chip per root ("📦 name • N SKP"). The × asks for confirmation, then removes the root.
- **Theme, language and density** go to `localStorage` (`acf_theme`, `acf_lang`, `acf_density`) and also to Ruby via `save_ui_prefs`.
- **Cards:**
  - Every card: thumbnail (lazy `<img>`, with an SVG fallback), name, usage badge `N×`, and a ☆/★ favourite toggle.
  - Components add: Insert, a dimensions button, Preview, and a "Drag" badge.
  - Materials add: meta (code • manufacturer • collection • folder • KB), scope (instance / definition), H/V, Stretch (on), APPLY, and 🎨 paint.
- **Mouse:**
  - Click selects and updates the preview.
  - Double-click a component inserts it.
  - HTML5 drag: if the card is dropped outside the page (`dragend` with `dropEffect==='none'`) or onto `#previewPane`, the component is inserted.
  - Insert = `model.place_component(def)`, so the component follows the cursor in SketchUp.
- **Preview pane:**
  - Metadata, zoom (0.5–2.5, step 0.1).
  - Primary button: "Vendos komponentin" (place component) or "Apliko materialin" (apply material).
  - Favourite, Preview 3D (a temporary instance at the origin, zoomed) and Cancel 3D.
- **Component size lab:**
  - `compWidth`, `compDepth`, `compHeight`, prefilled from the `*_mm` metadata. Ruby treats them as **cm** (see CF-03).
  - Buttons:
    - Read selection.
    - Apply to selection (non-uniform scale about the centre and the base).
    - Insert with dimensions.
    - Rename.
    - Open the AJ Cabinet Editor or the Smart Editor 3D (RK).
    - Replace selected.
    - Save to library (`definition.save_as`).
    - Make unique.
    - Duplicate +100 mm X.
    - Rotate Z 90°.
    - Set Z=0.
- **Material Live Lab:**
  - Metadata fields: code, manufacturer, collection, price, tags. Saved to a sidecar `<file>.armendi.json`.
  - H/V orientation and Stretch / Real.
  - Scale −/+ (step 0.05, range 0.25–3), slider 25–300 % (step 5), presets 50/75/100/112/150/200/250/300.
  - Every change re-applies at once with scope `instance`; the slider applies when released.
- **About modal:** license type, expiry, days left, source, customer and PC ID. Buttons: Copy PC ID, Kontrollo online (check online). When unlicensed, a code input ("AL1…") and Aktivizo (activate).
- **Keyboard:** none. The hint text mentions "/" for search but it is not implemented.

### 2.3 Thumbnails, paint tool, apply logic

- **Component thumbnails:**
  - `Sketchup.save_thumbnail` → `data/thumbnails/<md5(normalised path)>.png`, cached in the index.
  - Virtual `ajcabinet://` items render lazily: an IntersectionObserver (rootMargin 320 px) calls `request_component_thumbnail(path)`, and Ruby answers `componentThumbnailReady({path, thumbnail})`. The image is rendered from parametric geometry through the IntegrationBridge.
- **Material thumbnails:** the image file itself. A `.skm` file is copied raw to `mat_thumbnails/` (broken, see CF-08).
- **Paint tool** (`material_paint_tool.rb`):
  - Custom cursor.
  - Left click: pick, then `best_picked`. If it is a `Face`, get or create the material named after the file basename (texture = the file) and set both the front and back material in one operation, "Paint Face". There is no UV fit.
  - A click on a group or instance does nothing.
  - Esc pops the tool.
- **apply_material** (selection based):
  - Face: set front and back, then fit the texture.
  - Group or instance:
    1. With scope `instance`, `make_unique` first.
    2. Set the container material and every face of the definition.
    3. Fit only the faces parallel to the largest face (|dot| > 0.985), using their shared bounding box.
  - **Fit:** U = world X or Y (whichever spans more) and V = world Z, projected onto the face plane. Vertical swaps U and V.
    - `stretch`: one tile across the bbox divided by scale, centred.
    - `real`: repeats = span / texture size × scale. This is only reached when stretch is true (CF-04).

### 2.4 settings.html: Update Center PRO

| UI (gloss) | Config key | Default | Effect |
|---|---|---|---|
| Library cards: path, update checkbox, Fshi (remove), Kthe backup (roll back) | `libraries` [] | [] | component roots |
| Per-library "Google Drive folder link / ZIP URL", Ruaj URL (save), TURBO UPDATE | `library_update_urls` {path: url} | {} | admin-protected |
| Backup automatik (automatic backup before update) | `backup_before_update` | true | |
| FAST Backup (NTFS hard links) | `fast_backup` | true | `File.link` into `<parent>/ARMENDI_BACKUPS`; falls back to copy |
| Performance Mode | `performance_mode` | true | load the cached index; scan only on request |
| TURBO Smart Sync | `turbo_update` | true | skip unchanged Drive files; parallel download |
| Shkarkime paralelisht (parallel downloads) | `turbo_workers` | 6 (1–10) | |
| Mbaj N backup-et (keep N backups) | `backup_retention` | 3 (1–20) | |
| Plugin update URL, Kontrollo (check), UPDATE RBZ | `plugin_update_url` | "" | |
| License control URL / check every N h / offline grace h | `license_control_url`, `license_check_hours`, `license_offline_grace_hours` | "", 6 (1–168), 72 (1–720) | §6 |
| ADMIN MODE: PIN, set / unlock / lock; badge PA PIN / LOCKED / UNLOCKED (no PIN / locked / unlocked) | `admin_pin_hash`, `admin_mode_enabled` | "", false | while locked, `.admin-protected` inputs are disabled and Ruby strips URL and license keys from saves |
| Shto folder (add folder), UPDATE SELECTED (sequential queue), HEALTH CHECK, Ruaj të gjitha (save all), Mbyll (close) | | | |

Keys with no control on this page: `material_libraries`, `material_libraries_initialized` (if false, the material roots default to `libraries`), `ui_theme`, `ui_lang`, `start_mode`, `auto_scan` (false).

### 2.5 dashboard.html (HOME)

- **Stats:** components (including virtual AJ cabinets), materials, favourites, performance mode (FAST INDEX / FULL SCAN).
- **Tiles:**
  - KUZHINA / KOMPONENTËT (kitchen / components)
  - MATERIALET PRO
  - FAVORITET (favourites), RECENT, MOST USED: each opens Components with a quick filter applied after 0.25 s
  - ROOM BUILDER
  - ARMENDI OFFER PRO
  - PROJECT LIBRARY
  - DUPLICATE DETECTOR
  - HEALTH CHECK
  - UPDATE CENTER
  - ADMIN MODE
- **Panels:**
  - Smart Collections chips with counts.
  - Bibliotekat (libraries): LOCAL OK/PROBLEM, URL OK / "URL mungon" (URL missing).
  - Të fundit (recent, top 8), with Preview 3D.
  - Project Library: model definitions tagged `ArmendiLibrary/source_path`, sorted by instance count.
- **Duplicate detector:** groups by normalised name + byte size, then by SHA-256 inside each group.
- **Health check:** for each library, exists / writable / has URL. Also: index caches exist, plugin URL set, backup root writable.
- **Smart collection** rules (regex on name + folder + category; Albanian and English keywords):

| Collection (gloss) | Trigger words |
|---|---|
| Kolona (tall columns) | kolon, column, tall, pantry |
| Poshtë (base) | posht, base, lower |
| Lartë (wall) | lart, wall, upper, hanging |
| Ishuj (islands) | ishull, island |
| Frigorifer (fridge) | frigor, fridge |
| Furra (oven) | furr, oven, micro |
| Lavaman (sink) | lavaman, sink |
| Këndore (corner) | kend, corner |
| Sirtarë (drawers) | sirtar, drawer |
| Dyer (doors; dashboard only) | der, door, front |
| Tjera (other) | everything else |

### 2.6 Ruby callbacks (`loader.rb`)

**Finder dialogs:**

| Callback | Payload | JS reply |
|---|---|---|
| ready | – | `setUsageCounts(map)`, `setRecentList([paths])`, `setUiPrefs({theme, lang, mode})`, `configureStandaloneMode(mode)`, then a chunked list load, then `set*LibraryRoots([{path, name, exists, count}])` |
| load_components / load_materials / refresh(mode) | mode | `beginBulkLoad()`, `set*List([], favs)`, `append*List(chunk of 60)` once per timer tick, `endBulkLoad()` |
| add_/remove_/rescan_component_folder(s), *_material_folder(s) | path | `set*LibraryRoots`, `*FolderMessage(text)` |
| save_ui_prefs | theme, lang, mode | – |
| load_component | path | place the component; usage +1; recent touch → `updateUsage(path, n)`, `setRecentList` |
| insert_scaled_component | path, w, d, h (cm) | instance at the origin, scaled, selected |
| apply_material | path, scope, orientation, stretch, scale, mode | – |
| paint_material | path | pushes the paint tool |
| toggle_favorite | path | `updateFavoriteState(path, bool)` |
| request_component_thumbnail | path | `componentThumbnailReady({path, thumbnail, error?})` |
| preview_component_3d / cancel_component_preview_3d | path | `selectionActionResult({note})` |
| save_material_metadata | path, JSON {code, manufacturer, collection, price, tags[]} | `materialMetadataSaved({ok, message})` |
| read_selected_component_dims | – | `fillComponentDims({width, depth, height, name, note})`; width = bbox Y, depth = X, height = Z, in cm |
| apply_component_dims_to_selected | w, d, h | `componentDimsApplied({note})` |
| replace_selected_component, selection_action (make_unique / duplicate / rotate_z_90 / floor_z0 / rename), save_selected_component, open_aj_cabinet_editor, open_smart_component_editor | | `selectionActionResult({note})` |
| get_license_status / refresh_license_status / activate_license(code) | | `setLicenseStatus(status)`, `licenseActivationResult(result)` |

**Settings dialog:**

- `ready` → `applySettings(settings + {admin_unlocked, current_version})`.
- `save_settings(JSON)`.
- `select_directory` → `addLibraryPath(path)`.
- `update_library(localPath, url, idx)`: runs in a worker thread, polled every 0.15 s. Replies `updateProgress(idx, {percent, message, current, total, file})` and `updateResult(idx, {ok, message, mode})`.
- `update_plugin(url)` → `pluginUpdateProgress` / `pluginUpdateResult`.
- `check_plugin_update(url)` → `pluginCheckResult({ok, current_version, online_version, filename, checksum_available, update_available, changelog, message})`.
- `set_admin_pin` / `unlock_admin` / `lock_admin` → `adminResult({ok, unlocked, message})`.
- `health_check` → `healthResult({ok, checks[{name, ok, detail}]})`.
- `rollback_library(path)` → `rollbackResult`.
- `cancel_settings` closes the dialog.

**Dashboard:**

- `ready` → `Studio.setState(state)`.
- `open_module(name)`: components, materials, settings, room_builder, offer_pro.
- `quick_filter(f)`.
- `refresh_indexes`.
- `detect_duplicates` → `Studio.onDuplicates`.
- `health_check` → `Studio.onHealth`.
- `preview3d(path)` / `cancel_preview3d` → `Studio.notify`.
- The state object: `{version, components, materials, favorites, libraries[{path, name, exists, writable, update_url}], smart_collections{name: n}, popular[], recent[], project_library[{name, path, category, count, collection}], performance{…}}`.

### 2.7 Data files (`armend_component_finder/data/`)

| File | Schema |
|---|---|
| config.json | keys from §2.4. Shipped defaults: libraries [], auto_scan false, ui_theme "midnight", ui_lang "sq", start_mode "components", performance / backup / fast / turbo true, retention 3, workers 6, license 6 h / 72 h |
| favorites.json | `{"favorites":[paths], "collections":{name:[paths]}}`; `collections` is unused |
| recents.json | MRU array of raw paths, capped at 80, e.g. `["ajcabinet://catalog/BZ-1000-2D", …]` |
| usage.json | `{normalisedPath: count}`. Normalising turns `\` into `/` and collapses `//`, so a stored key looks like `ajcabinet:/catalog/IG-1000-1800-2D` |
| component_index.json | `{"components":[{path, name, category (first sub-folder or "General"), size, thumbnail (file URI), folder (relative), mtime, code, manufacturer, tags[], dimensions{}, smart_collection}]}`. An entry is reused when size and mtime are unchanged |
| material_index.json | `{"materials":[{path, name, category, size, thumbnail, folder, mtime, code, manufacturer, collection, price, tags}]}`. Scanned extensions: .jpg .jpeg .png .skm |
| `<file>.armendi.json` (sidecar) | `{code, manufacturer, collection, price, tags[], dimensions?}`. Fallbacks when missing: code from a name-prefix regex; manufacturer and collection from the 1st and 2nd sub-folders; tags from folder words (max 24); dimensions from `NNNxNNN[xNNN]` in the name, as mm |
| `.armendi_remote_sync.json` (in each library root) | `{version:2, folder_id, updated_at, files{relpath:{id, resource_key}}, fast_pack?{id, name}}` |
| Backups | `<lib parent>/ARMENDI_BACKUPS/<name>_<sha1-10>/<YYYYmmdd_HHMMSS>/` + `_armendi_backup.json {source, created_at, files, mode, hardlinks, copied}`. Rollback first moves the current folder to `<lib>.before_rollback_<stamp>` |

Library roots can be registered from three places: Settings, the Finder's add-folder buttons, and the public `ArmendComponentFinder.register_component_library(path)`.

### 2.8 Update mechanism (generic)

- **Library update:**
  1. Optional backup (mapped to 1–11 % of the progress bar).
  2. If the source is a **Google Drive folder**:
     - The public folder view is scraped (HTML, several URL variants).
     - If an `ARMENDI_FAST_UPDATE[_vN].zip` exists, the highest version is downloaded once and merged. If its file id matches the cached one, nothing is downloaded.
     - Otherwise the folder is listed recursively, unchanged Drive ids are skipped, the rest download in parallel into a staging folder, and staging is merged.
  3. If the source is any other URL: download the ZIP, check the PK signature, extract (Windows `tar.exe`, falling back to PowerShell `Expand-Archive`), strip a single wrapper folder, merge.
- **Merge rules:** non-destructive. Files are replaced atomically (temp file, then rename). Local-only files are kept.
- **HTTP behaviour:** browser User-Agent, cookie jar, Drive's confirm page handled, 10 redirects, 3 retries on 429/5xx, http/https only, path-traversal guard.
- **Plugin update:**
  - Scan the Drive folder for `*.rbz`. Pick the newest by the version in the filename (`vX.Y.Z[.W]`) and compare it with the host version.
  - An optional `.sha256` or `SHA256SUMS.txt` must match. An optional changelog is shown.
  - Install with `Sketchup.install_from_archive`, then ask for a restart.

---

## 3. Redakto Komponenten ("edit components") and the structure editor

Files: `library_studio/vendor/redakto_komponenten/` (`loader.rb` about 2475 lines, `ui/dialog.html`, `ui/structure_editor.html`, `core/settings_manager.rb`).
Version 4.0.1. The command is **COMPONENT EDITOR PRO 3D** (toolbar and menu).

### 3.1 What it edits

- **Root:** the first selected Group or ComponentInstance. It stays fixed until the dialog closes.
- **No observers.** The data reloads only on REFRESH, after each action, and after undo/redo.
- **Parts:**
  - All nested Group/Component children, recursively (`MAX_DEPTH=8`, `MAX_PARTS=1200`).
  - Each part is addressed by an **index path** such as `[2,0,1]`: the child index at each level, counting only groups and components. Its id is `path.join('.')`.
- **Per-part edits:** name, hidden, locked, material, move, rotate, resize, mirror, duplicate, delete, and custom attributes.
- **Not edited:** Dynamic Component attributes, tags, definition names.
- **Attributes:**

| Dictionary | Level | Keys |
|---|---|---|
| `RK_PART` | per part | `smart_role`, `thickness_lock`, `thickness_axis` (x\|y\|z), `thickness_mm` |
| `RK` | per root | `x_cm`, `y_cm`, `z_cm`, `panel_thickness_cm`, `soklla_cm`, `feet_cm`, `smart_resize`, `resize_engine`, `top_layout` / `bottom_layout` (between\|outside), `structure_*_pid`, `structure_envelope_*`, `simple_*_pid` / `_layout`, `independent_structure_engine` |
| `AJ_CABINET_PART` | read | `role`, `code` |
| `AJ_CABINET_SYSTEM` | read | `source` (catalog\|gola), `axis_standard`, `panel_thickness_mm`, `plinth_height_mm`, `leg_height_mm` |
| `AJ_CABINET_SYSTEM.part_overrides_json` | written | `{code:{length, width, thickness}}` in mm, kept in sync for the cut list |

- **Role detection**, in priority order:
  1. A manual `smart_role`, unless it is `auto` or `free`.
  2. The AJ role mapped: SideLeft/Right → side, Front → door, Back → back, HardwareFoot → leg, Gola* → hardware, Stretcher → panel, and so on.
  3. A name regex (Albanian, English, German):

| Name matches | Role |
|---|---|
| `këmb` (leg) | leg |
| `mentesh\|dorez\|blum\|hettich` (hinge, handle, brands) | hardware |
| `furr\|frigor` (oven, fridge) | appliance |
| `sokll` (plinth) | plinth |
| `derë\|front` (door) | door |
| `sirtar` (drawer) | drawer |
| `tavan\|top` | top |
| `fund\|bottom` | bottom |
| `raft` (shelf) | shelf |
| `shpin\|hdf\|back` | back |
| `ansor\|side\|faqe` (side) | side |
| `panel\|pllak\|mdf\|iver\|travers` (panel, board, stretcher) | panel |
| anything else | part |

- **Units and axes:** cm for root dimensions, mm for part edits and the preview. UI axes: X = depth ("Thellësia"), Y = width ("Gjerësia"), Z = height. X and Y are swapped internally for AJ cabinet roots.

### 3.2 Main dialog (1480×860, minimum 1080×650)

- **Top bar:**
  - ↶ UNDO, ↷ REDO, ZOOM MODEL, REFRESH.
  - HAP/MBYLL (open / close doors).
  - VIZATIM TEKNIK (technical drawing), EXPLODED, MONTIM (assembly), PRODHIM (production), DXF, RUAJ SKP (save SKP). These delegate to `AJCabinetProductionSystem` when it is loaded.
  - FSHEH PANELIN (hide the side panel).
  - Primary button: ⚡ SMART RESIZE.
- **Left panel "STRUKTURA"** (structure):
  - `#search` filters on name, material, role and type.
  - Role chips: TË GJITHA (all), DYER (doors), SIRTARË (drawers), PANELE (panels: panel, side, top, bottom, back, plinth), RAFTE (shelves).
  - A flat tree indented `depth×12px`, each row showing name, ROLE and `X×Y×Z` mm. Row classes mark selected / hidden / locked.
- **Viewport** `#canvas`, a 2D-canvas software renderer:
  - Draws the real face polygons sent by Ruby (≤ 3500 faces; faces over 48 vertices are decimated). They are sorted back to front and filled with the material RGBA at alpha 0.72. Parts without faces are drawn as bounding boxes.
  - View chips: ISO (yaw −0.72, pitch 0.48), PARA (front), MBRAPA (back), MAJTAS (left), DJATHTAS (right), LART (top), FIT.
  - Mode chips: SELEKTO (select), GIZMO MOVE, GIZMO RESIZE.
  - Orthographic projection. Scale = `min(w,h)·0.72 / sceneExtent · zoom`.
- **Mouse and keyboard:**

| Input | Behaviour |
|---|---|
| Drag | Orbit: yaw += dx·0.009; pitch is clamped to ±1.52 |
| Shift + drag | Pan |
| Wheel | Zoom ×exp(−dy·0.0012), clamped 0.15–10 |
| Click without drag | Pick: topmost polygon by point-in-polygon, otherwise the smallest 2D bounding rectangle |
| MOVE gizmo | X/Y/Z arrows. The drag delta is projected onto the screen axis and divided by the scale to get mm. On mouse-up, if ≥ 0.1 mm, it sends `move{axis:Δ, mode:'global'}` |
| RESIZE gizmo | 6 face handles. On mouse-up it sends `resize_handle{axis, side, delta}`; the opposite face stays fixed and the minimum is 1 mm |
| Ctrl+Z / Ctrl+Y / Ctrl+Shift+Z | Undo / redo |
| Delete | Delete the selected part after a confirm |

Keys are ignored while focus is inside an input.

- **SMART CABINET RESIZE panel** ("pa deformim" = without deformation):

| Label (gloss) | id | Default | Units |
|---|---|---|---|
| X / Thellësia (depth) | rootX | measured | cm |
| Y / Gjerësia (width) | rootY | measured | cm |
| Z / Lartësia (height) | rootZ | measured | cm |
| Panel standard | panelT | 1.8 | cm |
| Soklla (plinth) | soklla | 10 | cm |
| Këmbët (feet) | feetH | 10 | cm |
| Mbaj panelin standard (keep standard panel) | forcePanelT | PO (yes) | 1/0 |
| Pika fikse (fixed point) | smartAnchor | min | min / center |
| Mos deformo këmbë, doreza… (don't deform feet, handles…) | preserveHardware | checked | bool |

- **Selected-part editor.** Each action is one undo step, "Editor PRO - `<action>`":
  - Name (EMËR) → `rename`. Smart role select + RUAJ ROLIN (save role) → `smart_role` (`auto` deletes it).
  - SELEKTO NË SKETCHUP (select in SketchUp) → sets the active path and selects the part.
  - FSHEH/SHFAQ (hide/show), BLLOKO/ZHBLOKO (lock/unlock).
  - **Move** (mm): `moveX/Y/Z`, `axisMode` local/global → `move{x, y, z, mode}`. The inputs reset to 0 after sending.
  - **Rotate:** `rotAxis` z, `rotDeg` 90 → about the bbox centre.
  - **Resize:** `sizeX/Y/Z` (mm, local), anchor origin / min / center / max. Target values ≤ 0 keep the current size, and a thickness lock overrides its axis.
  - **Thickness lock:** `thickLock`, `thickAxis`, `thickMM` 18.
  - **Align inside parent:** X/Y/Z × MIN / QENDËR (centre) / MAX, plus `alignMargin` 0.
  - **Material:** model materials (≤ 800) → APLIKO (apply). HIQ (remove) clears it.
  - **Copy / Mirror:** `copyX/Y/Z` → `duplicate_offset`. MIRROR X/Y/Z = scale −1 about the bbox centre.
  - DUPLIKO (duplicate; copies the RK attributes, name, material and hidden/lock), FSHIJ PJESËN (delete part).
  - Locked parts reject every action except `lock`. A shared root is made unique first.
- **Smart resize algorithm** (`apply_dims` → `smart_resize_root!`):
  1. Persist the options.
  2. **GOLA/AJ parametric roots** are **not** scaled. They call `AJCabinetProductionSystem.update_cabinet({pid, width:Y·10, height:Z·10, depth:X·10, …})` and rebind to the rebuilt instance.
  3. Otherwise, per child (recursive, nested definitions made unique):
     - Find the **fixed axes**:
       - legs: all axes; Z is forced to `feet_cm`.
       - hardware and appliances: all axes, when "preserve" is on.
       - panel roles or auto-detected thin parts (thinnest axis ≤ max(2.4·panel, 45 mm) and longest axis ≥ 3·thinnest): the thinnest axis.
       - With "force", board roles with thickness 8–40 mm get exactly `panelT`.
       - plinth: Z is forced to `soklla`.
       - A manual lock wins over all of the above.
     - Compute the **target bounds**:
       - A free axis is remapped proportionally into the new root box.
       - A fixed axis keeps its size and sticks to the nearer edge when within tolerance (max(1.8·panel, 12 mm), or 1.8 % of the size). Otherwise it keeps its relative centre.
       - The new box starts at the old min (anchor `min`) or is centred (anchor `center`).
     - Leaf parts are resized, then translated so their centres match the targets.
     - Non-orthogonal rotations are only translated, and a warning is recorded.
  4. Re-apply any saved top/bottom layout, write the RK attributes, and reply with a note plus up to 3 warnings.
- **Callbacks:**

| JS → Ruby | Args | Reply |
|---|---|---|
| rk_editor_ready | – | `loadEditor(payload)` |
| rk_refresh | – (re-picks the root) | `loadEditor` |
| rk_apply | x, y, z, t, s (cm), world=false, options_json `{feet_cm, force_standard_panel_thickness, preserve_hardware_size, smart_anchor}` | `loadEditor(+note/ok)` |
| rk_part_details | path_json | `showPartDetails(d)` |
| rk_part_action | path_json, action, payload_json | `actionResult({ok, note, data})` |
| rk_select_in_model | path_json | `setMessage(note, ok)` |
| rk_undo / rk_redo | – | `loadEditor` (80 ms later) |
| rk_zoom_root | – | – |
| rk_toggle_open, rk_save_skp, rk_report_technical / exploded / assembly / production, rk_export_dxf | – | `setMessage` |

- **`loadEditor` payload:**
  - Top level: `{ok, root_name, root_dims{x_cm, y_cm, z_cm, panel_thickness_cm, soklla_cm, feet_cm, force_standard_panel_thickness, preserve_hardware_size, smart_anchor, top_layout, bottom_layout}, root_box{corners, center, size_mm}, root_faces[{points[[mm]], color[r,g,b,a]}], parts[…], materials[{name, color}], roles{role:n}, preview_faces, preview_truncated, structure_status{sides_found, top_found, bottom_found, width_axis}, note}`.
  - Each part: `{id, path, depth, name, type:'group'|'component', role, smart_role, visible, locked, material, material_color, corners[8], center, size_mm, world_size_mm, children, thickness_lock/axis/mm, faces}`.

### 3.3 Structure editor ("EDITOR TAVAN / FUND / TRAVERSË" = top / bottom / stretcher)

- `HtmlDialog` 700×720 (minimum 560×600). Opened by `ArmendiCabinetStudioPro.open_structure_editor` (the quick-editor "structure" tile).
- **Shows** a flat list of the root's **direct** children as `{index, pid, name, role, size_mm}`, feeding 5 dropdowns:
  - `leftPart` / `rightPart`: ANËSORJA MAJTAS / DJATHTAS (left / right side).
  - `topPart` + `topMode`: between ("MES ANËSOREVE" = between the sides) or outside ("MBI ANËSORET" = on top of the sides).
  - `bottomPart` + `bottomMode`: between, or outside ("NËN ANËSORET" = under the sides).
  - `traversePart` + `traverseMode`: between, or full ("GJERËSI E PLOTË" = full width).
  - Buttons: RIFRESKO (refresh), ZOOM KORPUSIN (zoom to cabinet). A `#status` line.
- **Auto-detection:**
  - Saved pids take priority.
  - Sides: role `side`, or a part ≥ 55 % of the height and 2–60 mm thin. The pair with the largest centre separation wins, which also sets the width axis (X or Y).
  - Top / bottom: a horizontal panel 2–60 mm thick, wider than 4× its thickness, nearest to max / min Z.
  - Stretcher: AJ role `Stretcher`, or a name matching `travers|stretcher|lidhës`.
- **Operations** (one APLIKO per kind; only resize and move of the chosen panels):
  - Stretcher: width spans the inner faces of the sides (between) or the outer faces (full).
  - Bottom: the panel width becomes inner or outer. It moves to the lowest Z among bottom, left and right. The sides' lower edges go to that Z (between) or to Z + panel thickness (outside). The sides' upper edges must stay put, checked within 0.8 mm.
  - Top: the mirror of the bottom operation.
- **Engine:** up to 4 passes of "scale one parent axis about the bbox centre, translate, verify within 0.8 mm". On failure it raises and the whole operation is aborted. On success it writes the RK pids and layouts, sets `RK_PART.smart_role`, and syncs the AJ part overrides.
- **Callbacks:**
  - `rk_structure_ready` / `rk_structure_refresh` → `loadStructure(payload)`.
  - `rk_structure_apply_one({kind:'top'|'bottom'|'traverse', mode, left_index, right_index, panel_index})` → `loadStructure({…, note, ok})`.
  - `rk_structure_zoom`.
  - JS validation before sending: left ≠ right, panel set, panel is not a side.
  - `rk_structure_apply_safe` and `rk_structure_layout` exist in Ruby but have no UI.

### 3.4 Settings

Stored with `Sketchup.read_default/write_default('armendjetishi_redakto_komponenten', key)`, which is the Windows registry:

- `panel_thickness_cm` = 1.8
- `soklla_cm` = 10
- `feet_cm` = 10
- `use_world_axes` = false (forced to false on apply)
- `smart_cabinet_resize` = true
- `force_standard_panel_thickness` = true
- `preserve_hardware_size` = true
- `smart_anchor` = 'min'
- `auto_open` = false (unused)

---

## 4. Room Builder Pro v3 (`library_studio/vendor/room_builder_pro_v3/`)

- Module `AJE::RoomBuilderProV3`, version 3.0.0 "build4.8". About 1200 lines in `room_builder_pro_v3_main.rb`.
- **Commands** (menu and toolbar "ROOM BUILDER PRO"):
  - Krijo Dhomë (create room)
  - Hapje Derë/Dritare (door/window opening)
  - Redakto Dhomë (edit room)
  - Settings

### 4.1 What it builds

- A rectangular or free-polygon room inside one group, `AJE_Room` (tag `AJE_Walls`).
- Inside the room group:
  - Wall groups `Wall_01…Wall_NN`.
  - Optional `Floor` slab (tag `AJE_Floor`) and `Ceiling` slab (tag `AJE_Ceiling`).
- Door and window **openings** are through-holes cut into a wall. No frames, no components, no materials.
- Settings are **per model**, in dictionary `AJE_RBP_SETTINGS`:
  - `units`: mm / cm / m / in (default mm).
  - `lang`: sq / en (default sq).
  - Edited through an inputbox.
- Length parsing:
  - A number is multiplied by the unit factor.
  - A string goes through `Sketchup.parse_length` first, which uses the model units. Only if that fails is it parsed as a number (comma allowed) × the unit factor.

### 4.2 Create room: `UI.inputbox` (no interactive drawing, no VCB)

| Prompt (gloss) | Default | Choices / units |
|---|---|---|
| Dimensionet janë (dimensions are) | Jashtë (outside) | Jashtë / Brenda (outside / inside) |
| Forma (shape) | Drejtkëndore (rectangular) | Drejtkëndore / Segmente (L, kënd) (segments: length, angle) |
| Gjatësia L (length) | 5000 | user units |
| Gjerësia W (width) | 4000 | user units |
| Lartësia H (height) | 2800 | user units |
| Trashësia e murit T (wall thickness) | 200 | user units |
| Lista e mureve (wall list) | e.g. "4000,0; 2000,90; 3000,-90" | segments mode |
| Dysheme? / Tavan? (floor? / ceiling?) | Po / Po (yes / yes) | Po / Jo |
| Floor / ceiling thickness | 50 / 50 | user units |
| Offset | 0 | slabs only |
| Slab nga (slab footprint from) | Jashtë (outside) | Jashtë / Brenda |

- **Rectangle algorithm:**
  - With Brenda (inside), the outer size is L + 2T by W + 2T.
  - Outer rectangle at z=0; inner rectangle inset by T.
  - Wall *i* is the quad `outer[i], outer[i+1], inner[i+1], inner[i]`. These trapezoids give **45° mitred corners**. Each is push-pulled by H, so walls always span z 0..H.
  - Floor: the outer polygon, from z = offset − floorT up to offset.
  - Ceiling: the inner or outer polygon (per `slab_from`), from H + offset up by ceilT.
  - One undo step, "Room Builder Pro".
- **Segments mode:**
  - A modal table dialog (520×420) with rows (Gjatësia = length, Këndi ° = angle). Default rows: 4000,0 / 2000,90 / 3000,0.
  - Buttons: Shto Mur (add wall: 1000,0), Fshi të fundit (delete last; at least 1 row stays), Anulo (cancel), OK.
  - Callbacks: `apply(JSON [[len, ang], …])`, `cancel`.
  - **Angles are absolute headings**: 0 = +X, 90 = +Y.
  - The path starts at the origin, needs ≥ 3 segments, and auto-closes.
  - Winding comes from the signed area. Outward normal = dir × Z (flipped for clockwise paths).
  - Outside mode offsets T inward; Inside mode offsets T outward.
  - Each wall is a plain offset quad, so corners overlap or leave a T×T notch. **There is no corner join.**
  - Slabs use the raw path polygon.
  - Segment walls get no `type` attribute.
- **Room attributes** (dictionary `AJE_RoomBuilder`):
  - `version`, `shape` (RECT), `dim_mode`, `L`, `W`, `H`, `T`, `make_floor`, `make_ceiling`, `floor_t`, `ceiling_t`, `slab_off`, `slab_from`.
  - Segments mode: `mode="segments"` and `segments`.
  - Values are stored **raw, without units**.
  - Rectangle walls get `type="wall"`.

### 4.3 Edit room

- The selection must contain an `AJE_Room`. The same inputbox opens (without shape and segments), prefilled from the attributes.
- It then **clears the whole group and rebuilds a rectangle.** Consequences:
  - Openings are lost.
  - Segment rooms become 5000×4000 rectangles.
  - The floor is rebuilt differently from create: it ends up above z=offset instead of below.

### 4.4 Openings (interactive tool)

1. Pre-select a wall: a group or component with `type=="wall"` or a name starting `Wall_`, or a face inside one.
2. An inputbox asks:
   - Derë / Dritare (door / window). A label only; the behaviour is the same.
   - Gjerësia (width) 900.
   - Lartësia (height) 2100.
   - Lartësia nga dyshemeja (sill height) 0.
   - Vendosja (placement): Me klikim (by click), Qendër (centre), Majtas + Distancë (left + distance), Djathtas + Distancë (right + distance).
   - Distanca (distance) 1000.
3. Tool behaviour:
   - `onMouseMove`: casts the pick ray into wall-local space (the wall transform only) against vertical faces and draws a black rectangle preview.
   - `onLButtonDown`: cuts the opening.
   - The tool stays active, so each click cuts another opening. There is no key handling and no VCB.
4. Geometry:
   - Face axes: u = (n.y, −n.x, 0) and v = Z.
   - Base edge = the longest segment at the face's minimum Z.
   - Opening centre: z = base + sill + h/2. Along the wall: the clicked point, the midpoint, or start + dist / end − dist. Distances are measured to the opening **centre**.
   - A w×h face is pushed through the wall thickness (from the bounds along n; fallback 200 mm).
   - One undo step, "Hapje Derë/Dritare" (door/window opening).

---

## 5. Armendi Offer Pro (`library_studio/vendor/armendi_offer_pro/`, v0.6.0)

- It is a small **CRM + quoting** tool: clients, projects, a product catalogue, offers with version history, a BOM, and payments / a client ledger.
- It is **not** a parametric cabinet calculator: no edge-banding metres, labour lines or per-m² board pricing.
- Dialog: 1180×760 (minimum 900×620), pref key `ArmendiJetishi_OfferPro_Main`.
- JS: object `AOP` in `app.js`. On init it adds a blank line and calls `sketchup.ready()`.

### 5.1 Screens (left nav `button[data-tab]` → `section#tab-<id>`)

| Tab | Label (gloss) | Contents |
|---|---|---|
| dashboard | Ballina (home) | KPIs (offers, clients, products, Σ offer totals); 6 most recent offers. Offer table columns: Nr., V., Data, Klienti, Projekti, Statusi, Totali, actions Hap (open) / Historiku (history) / Print / Dupliko (duplicate) / Fshi (delete) |
| offer | Ofertë e re (new offer) | offer editor (below) |
| offers | Ofertat (offers) | search on number, title, status and client name/company |
| clients | Klientët (clients) | name\* (required), company, phone, email, address, notes; cards with offer count; Edito (edit) / Kartela (ledger) / Fshi (delete) |
| projects | Projektet (projects) | name\*, code ("PR-001"), client\*, status Aktiv / Në pritje / Përfunduar / Anuluar (active / on hold / finished / cancelled), notes. A project with offers cannot be deleted |
| products | Produktet (products) | name\*, code, category, cost, margin % (0), sale price, unit (copë = piece / m² / m / set / orë = hour), description, photo. "Llogarit çmimin" (calculate price): `price = cost × (1 + margin/100)`. SMART LINK to a SketchUp component (`component_key` / `path`) |
| bom | BOM / Materialet (BOM / materials) | from selection or model: components (code, name, manufacturer, dims cm, qty) and materials (m², 3 dp) |
| payments | Kartela / Pagesat (ledger / payments) | payment: client\*, offer, amount > 0, date, type Avans / Pagesë / Kthim (advance / payment / refund), method Cash / Bankë / Kartë / Tjetër (cash / bank / card / other), reference, note. Ledger per client: offered, paid, balance |
| settings | Cilësimet (settings) | company name, address, phone, email, currency (default "€"), default template, default print language, logo |

**Top bar:** "⚡ Ofertë nga modeli" (offer from model: reset, then import the model), "Hap databazën" (open database), "+ Ofertë e re" (new offer). A toast shows for 2.8 s.

### 5.2 Offer editor fields

| Label (gloss) | id | Default |
|---|---|---|
| Nr. ofertës (offer no.) | offerNumber | next number; blank → Ruby assigns `OF-YYYY-NNNN` |
| Data (date) / Vlen deri (valid until) | offerDate / offerValid | today / today + 15 days |
| Statusi (status) | offerStatus | Draft / Dërguar (sent) / Pranuar (accepted) / Refuzuar (rejected) |
| Klienti\* / Projekti (client / project) | offerClient / offerProject | choosing a project sets the client and fills an empty title |
| Titulli, Shënime / Kushtet (title, notes / terms) | offerTitle, offerNotes | |
| Zbritje globale % (global discount) | globalDiscount | 0 (0–100) |
| TVSH % (VAT) | vat | 0 |
| Avans € (advance) | advance | 0 |
| Template / Gjuha e printimit (print language) | offerTemplate / offerLanguage | modern / classic / minimal; sq / en / de |

- **Lines:** product / description, qty (1), unit, price, line discount %. Hidden fields: product id, image, cost, component key/path. Unmatched imports are highlighted.
- **Line sources:** ⚡ Nga selektimi (from selection), ⌂ Nga modeli (from model), Nga produktet (from products), + Manual.
- **Design capture:** `view.write_image` at 1800×1200 → `media/designs/…png`.
- **Summary:** subtotal, VAT, total, balance. Internal only ("not shown on the client offer"): cost, profit, margin.

### 5.3 Pricing formulas (Ruby `normalize_offer`, mirrored in JS)

```
line_total = qty × price × (1 − clamp(disc,0,100)/100)        (round 2)
line_cost  = qty × cost_price
subtotal   = Σ line_total ; cost_total = Σ line_cost
discounted = subtotal × (1 − clamp(global_discount,0,100)/100)
vat_amount = discounted × clamp(vat,0,100)/100
total      = discounted + vat_amount ; balance = total − max(advance,0)
profit     = discounted − cost_total ; margin% = profit/discounted×100 (0 if discounted≤0)
```

### 5.4 SketchUp import

- **Offerable entities:** any instance or group.
- **Metadata** comes from the definition's `ArmendiLibrary` dictionary, written by the Component Finder at placement: `source_path`, `category`, `folder`, `code`, `manufacturer`, `tags`.
- **Component key:** `path:<normalised lower-case path>`, or `name:<normalised name>`.
- **Dimensions:** from the world bbox in cm. **Width = Y, depth = X, height = Z.**
- **Catalogue match**, in order:
  1. Same key.
  2. Same path.
  3. Exact name.
  4. Code equal to, or contained in, the name.
- **Walk and grouping:**
  - Recursion depth ≤ 10. A matched or tagged entity is not descended into.
  - Selection scope also includes unmatched rows; model scope only includes matched or tagged components.
  - Rows are grouped by `(product id | key) | WxDxH`, with qty = instance count.
- **BOM:**
  - Recursion depth ≤ 14, with transforms multiplied.
  - Components are counted per key + dims.
  - Material area: Σ `face.area(transform)` per material display name, in² → m² (× 0.00064516). Faces without a material are skipped.

### 5.5 Outputs and persistence

- **Print HTML**, opened in the browser via `UI.openURL`. PDF comes from the browser's print dialog.
  - Offer: A4 with a sticky print button. Header (logo, company), meta (number, V`<version>`, date, valid until), client and project cards, positions table with images, totals, design image, notes, two signatures. Labels in sq/en/de; 3 CSS templates. File: `prints/<number>_V<n>_<lang>_<template>_<ts>.html`.
  - Client card "KARTELA E KLIENTIT": debit, credit, balance and history.
  - Payment receipt "FLETËPAGESË".
- **No CSV, Excel or JSON export.**
- **Storage:** `%APPDATA%\ArmendiOfferPro\database.json`.
  - Atomic write (`.tmp` then rename), pretty-printed UTF-8. On load it is merged shallowly over the defaults.
  - Media in `media/{designs,products,logos}`, print files in `prints/`.
- **Schema:**

```
settings{company_name("Kompania ime"),address,phone,email,currency("€"),logo_path,offer_template("modern"),print_language("sq")}
clients[{id,name,company,phone,email,address,notes,created_at}]
projects[{id,name,code,client_id,status,notes,created_at,updated_at}]
products[{id,name,code,category,cost_price,margin,price,unit,description,image_path,component_key,component_path,created_at}]
offers[{id,number,version,date,valid_until,status,client_id,project_id,title,template,print_language,items[…],design_image,
        global_discount,vat,vat_amount,advance,notes,subtotal,cost_total,profit,profit_margin,total,balance,created_at,updated_at}]
offer_versions[{id,offer_id,version,saved_at,note,snapshot}]   // max 30 per offer
payments[{id,number "FP-YYYY-NNNN",client_id,offer_id,amount,date,type,method,reference,note,created_at,updated_at}]
```

- **Numbering:** per year, highest NNNN + 1, padded to 4 digits.
- **Versioning:**
  - Re-saving archives the previous copy and bumps the version by 1.
  - Restoring archives the current copy first, then saves the snapshot as max(current, snapshot) + 1.
  - Duplicating gives a new id and number, status Draft, V1.

### 5.6 Callbacks (`sketchup.<name>(arg)` → `window.AOP.<fn>`)

| Callback | Payload | Reply |
|---|---|---|
| `ready` / `get_state` | – | `receiveState(db + {next_offer_number, next_payment_number, today, message, saved_offer_id?, saved_payment_id?})` |
| `save_client` / `save_project` / `save_product` | JSON | `receiveState` |
| `delete_client` / `delete_product` / `delete_offer` / `delete_payment` | id | `receiveState` |
| `delete_project` | id | blocked when offers are linked |
| `pick_product_image` / `pick_logo` | – | `onProductImage(path)` / `onLogoPicked(path)` |
| `get_selected_component_info` | – | `onComponentLinkInfo({ok, name, definition_name, component_key, component_path, category, folder, code, manufacturer, tags, width_cm, depth_cm, height_cm})` |
| `import_sketchup_items` | "selection" \| "model" | `onSketchupItemsImported({ok, items, found_count, position_count, matched_count, unmatched_count, message})` |
| `capture_design` | – | `onDesignCaptured(path)` |
| `save_offer` | JSON | `receiveState` with `saved_offer_id` |
| `get_offer_versions` | id | `onOfferVersions([…])` |
| `restore_offer_version` | version id | – |
| `duplicate_offer` | id | – |
| `print_offer` | JSON (unsaved forms allowed) | – |
| `generate_bom` | scope | `onBomGenerated({ok, components[], materials[{name, area_m2, unit}], component_count, material_count, message})` |
| `save_payment`, `print_client_card(id)`, `print_payment(id)`, `save_settings`, `open_data_folder` | | |

---

## 6. Library Studio shell, licensing and settings (mechanism only; no keys reproduced)

### 6.1 Shell

**`library_studio/toolbar.rb`** builds the toolbar "Armendi Edition Dizajni 3D" through `AJStudioPro.module_toolbar`. That call returns a null toolbar when the original toolbars are suppressed. Every button checks the licence first, then lazy-loads its tool:

| Button | Opens |
|---|---|
| HOME | CF dashboard |
| Components | CF components dialog |
| Materials | CF materials dialog |
| Settings | CF settings |
| UPDATE (RBZ update from the saved URL) | CF plugin update |
| COMPONENT EDITOR PRO 3D | RK |
| ROOM BUILDER Create / Edit / Openings (Dyer/Dritare = doors/windows) / Settings | Room Builder commands |
| ARMENDI OFFER PRO | Offer Pro |

- **`library_studio/main.rb`** (legacy standalone shell): menu "Armendi Edition Dizajni 3D" with:
  - Activate offline licence (PC ID), Show PC ID, Licence status.
  - The tool items above.
  - The toolbar is built only if the licence is valid.
- **`vendor_loader.rb`:**
  - Requires each vendor loader inside `suppress_ui`. This temporarily replaces `UI::Toolbar.new`, `UI.menu` and `UI.start_timer` with dummies, so the vendors cannot add their own UI. The originals are restored in `ensure`.
  - Each loader returns early if its constant is already defined.
- **`about.html`:** "Rreth ARMENDI CABINET STUDIO PRO" (about), "Version 5.6.1 • SketchUp Furniture Production Workflow". Cards: Qëllimi (purpose), what it aims to improve, author credit, and a production-safety disclaimer (verify dimensions, grain, edging, hardware and CNC settings). No callbacks. Shown in a 720×620 dialog.

### 6.2 Licensing (two near-identical implementations)

- **Locations:** `library_studio/license_manager.rb` (shell) and `armend_component_finder/core/license_manager.rb` (Finder; it reuses the host's data dir when one exists).
- **PC ID:**
  - Inputs: Windows MachineGuid (registry), SMBIOS UUID (CIM/WMI) and `PROCESSOR_IDENTIFIER`. Fallback: computer name | user | platform.
  - These are prefixed with a product seed, hashed with SHA-256, and shown as `ARM-XXXX-XXXX-XXXX-XXXX-XXXX` (the first 20 hex characters, grouped).
- **Licence code:** `AL1.<base64url(JSON payload)>.<base64url(signature)>`, RSA-SHA256.
  - It is verified against embedded **public** keys (current + legacy). The private key is not shipped.
  - Payload: `format` (`ARMENDI_LICENSE_V1`), `pc_id`, `type` ∈ {3D, 1M, 3M, 12M, 24M, PERM}, `started_at`, `expires_at` (required unless PERM), `customer`, `note`.
- **Validation:**
  - Signature OK.
  - `pc_id` equals the local ID (constant-time compare).
  - Started, not expired.
  - **Clock-rollback guard:** now must be ≥ `last_seen_at` − 12 h. `last_seen_at` is refreshed when more than 5 minutes have passed.
  - Remaining days are rounded up.
- **Storage:** `%APPDATA%\ArmendiLibraryStudio\License\license_v1.json` = `{code, activated_at, last_seen_at}`, written atomically. On macOS it lives under the home directory.
- **Remote control (Finder only):**
  - Downloads the newest `ARMENDI_LICENSE_CONTROL*.json` from a configured Drive folder, shaped `{format, payload, signature}`. The payload holds `licenses[{pc_id, enabled, type, expires_at, customer, note}]`.
  - Cached in `license_control_cache.json`. Refreshed every `license_check_hours` (6) or on demand.
  - A remote record overrides the local code. It is invalid if disabled or expired, or if the cache is older than `license_offline_grace_hours` (72) while a URL is configured.
- **UI flow:**
  - `ensure_active!` before every tool launch shows an OK/Cancel box with the PC ID, then the activation inputbox.
  - File activation (`.ajlic` / `.json` / `.txt`) is implemented but not wired to any menu.
  - The Finder's About modal shows the status object `{valid, expired, type, expiry, remaining, pc_id, customer, remote, note, error, remote_error}`.
- **Enforcement gap:** licence gating in the Finder is **JS-only**. The Ruby callbacks work without a licence.
- **Admin PIN** (Finder settings): an unsalted SHA-256 of a PIN of at least 4 characters, stored in config.json. It gates the update URLs and licence settings.

### 6.3 Where settings live (summary)

| Tool | Store |
|---|---|
| AJ Cabinet main dialog | project data in the model (Ruby); nesting sheet profiles in `localStorage` (`AJ_CABINET_SHEET_PROFILES_V1`) |
| Component Finder | `data/config.json`, favorites / recents / usage JSON, index caches; UI prefs also in localStorage (`acf_theme`, `acf_lang`, `acf_density`) |
| Redakto Komponenten | `Sketchup.write_default` (registry); per-root and per-part attributes |
| Room Builder | model attributes `AJE_RBP_SETTINGS`; room attributes `AJE_RoomBuilder` |
| Offer Pro | `%APPDATA%\ArmendiOfferPro\database.json` |
| Licence | `%APPDATA%\ArmendiLibraryStudio\License\license_v1.json` (+ Finder remote cache) |

---

## 7. Port notes checklist

### Cabinet UI (UI-)
- [ ] UI-01 Keep the two-level inspector: selecting a cabinet opens the quick launcher; selecting a panel opens the part editor. Debounce selection events (~60 ms).
- [ ] UI-02 Model every editor action as a typed command `{pid, …partial spec}` that the engine merges, then rebuilds. Rebuild once per commit, not per field.
- [ ] UI-03 Address panels by a stable `code` inside a cabinet, never by geometry index. Overrides stay keyed by code, and "Rikthe formulën" deletes the override.
- [ ] UI-04 Catalogue: render a virtualised list instead of capping at 500 rows. Keep substring search over code, name, category, description and type.
- [ ] UI-05 Keep the base-type heuristic (category matches base / drawer / fridge / bathroom / dresser → legs 100 + plinth). Make it data-driven per catalogue item.
- [ ] UI-06 Port the isometric/front/side box preview as a real 3D view (WebGL / Direct3D). Keep the live GOLA re-layout rules (notch zones, ±15 mm front split, vertical mirroring).
- [ ] UI-07 Insert modes: interactive placement (cursor follows, click places, minimum Z on the picked point) and auto-linear (append along +X with a 50 mm gap).
- [ ] UI-08 Panel thickness: presets 16/18/19/22 plus custom 6–60 mm. Outer W/H/D are invariant and the structural panels are recomputed.
- [ ] UI-09 Handles: rotation snaps to 0/90/180/270. The side-offset label follows the side choice. Length 0 means the model default.
- [ ] UI-10 Material mapping state (orientation, stretch/real, scale 0.25–3) is shared by every material browser in a window. Persist it per role when "save project" is set.
- [ ] UI-11 Role vocabulary: body, front, back, plinth, filler, gola, legs, worktop. Keep the visual decor separate from the physical production material and thickness.
- [ ] UI-12 Machine material aliases are keyed `material|decor|thickness(2dp)` per machine id (default `holzher_cut85`). They feed nesting group names and exports.
- [ ] UI-13 Edge banding per side (top/bottom/left/right) with material and thickness. Supply a batch editor with KEEP semantics and a draft-then-commit flow (one rebuild).
- [ ] UI-14 Auto-edge rule: fronts on 4 sides; carcass panels on the exposed edge; backs none.
- [ ] UI-15 Nesting: port the MaxRects (bssf/baf/blsf), guillotine (4 split rules) and panel-saw strip packers, and the lexicographic objective vectors. Run them in a Web Worker or background thread; extreme level is heavy.
- [ ] UI-16 Nesting grouping must use physical finish identity + thickness. Port the canonical-name stripping and substrate regexes, and exclude GOLA/profile parts.
- [ ] UI-17 Sheet-size resolution order: machine sheet → saved profile (mat → type → global, by thickness) → material DB score ≥ 5 → manual. Move profiles from localStorage into project/user settings.
- [ ] UI-18 Grain: rotation is blocked by "mos rrotullo", or by grain lock with any explicit grain. Kerf is added to every placement; trims are per side.
- [ ] UI-19 Manual nesting: snap candidates are trim lines, neighbour edges and kerf-offset edges. Prefer two-axis snaps, collision-check with kerf inflation, and recompute totals after each move.
- [ ] UI-20 The built-in quick offer (VAT 18 %, transport, installation) duplicates Offer Pro. Merge both into one offer engine.
- [ ] UI-21 Drawer stacks: ≤ 12 rows with exactly one AUTO row. Standard gaps are front/top/bottom; GOLA gaps are upper/central/normal/top/bottom. Refuse overflow.
- [ ] UI-22 Column editor: lock the total height. FRIDGE keeps the bottom and middle fixed with an AUTO top (≥ 80 mm); OVEN/MW use an AUTO top (≥ 100 mm).
- [ ] UI-23 Back panel modes: external (covers the outer size) or groove (inner + 2 × depth, depth ≤ panel − 2). Live door-gap preview validation: gap 0–30 mm, W > gaps + 60.
- [ ] UI-24 Reports and exports are server-side jobs taking the current nesting export as input. Keep the `lastNestingExport` schema as the contract.
- [ ] UI-25 Add keyboard shortcuts (none exist). Keep the debounced status/activity indicator, but drop the marquee contact text.

### Component Finder (CF-)
- [ ] CF-01 Enforce licensing in the backend; the original gates only in JS.
- [ ] CF-02 Use one canonical path key for favourites, recents and usage. Today usage keys are normalised but looked up raw, so counts show 0.
- [ ] CF-03 Dimension inputs are prefilled in mm but applied as cm (10× bug). Pick mm and label it.
- [ ] CF-04 "Real Scale" never runs because UV fitting only happens when stretch is true. Fix it in the port.
- [ ] CF-05 Replace the single-substring search with tokenised AND (optionally fuzzy) search.
- [ ] CF-06 Implement the advertised "/" search shortcut and keyboard navigation of the grid.
- [ ] CF-07 Paint tool: support groups/instances and UV fit, and offer the same scope options as Apply.
- [ ] CF-08 Extract real previews from .skm files instead of copying the zip as .png.
- [ ] CF-09 Refresh the open Finder windows after settings are saved.
- [ ] CF-10 Replace the chunked `execute_script` streaming (60 items per tick) with paging or virtual scrolling.
- [ ] CF-11 Define a provider interface for virtual `ajcabinet://` items (placement, thumbnails, replace).
- [ ] CF-12 Use one smart-collection keyword table; the dashboard and the index differ ("Dyer").
- [ ] CF-13 Drop or implement `favorites.collections` and `state.popular`.
- [ ] CF-14 Use a salted KDF for the admin PIN.
- [ ] CF-15 Replace Drive HTML scraping with an API or a release manifest; add signature checks for library packs.
- [ ] CF-16 Add an optional mirror mode (delete remote-removed files) to library updates.
- [ ] CF-17 Hard-link backups are only safe because updates replace files by temp + rename. Keep that invariant.
- [ ] CF-18 The width = Y, depth = X convention from world bounds breaks for rotated instances. Use definition bounds × scale.
- [ ] CF-19 Keep one source of truth for theme, language and density (today both localStorage and config).
- [ ] CF-20 Cabinet-context material picking (`{source, pid, role}`) must route Apply to the cabinet engine, not the selection.

### Redakto Komponenten (RK-)
- [ ] RK-01 Index-path part addressing goes stale after a delete or duplicate. Re-fetch the full payload after every edit, or use stable ids.
- [ ] RK-02 Units: root in cm, parts in mm. UI X = depth, Y = width; swap them for AJ cabinet roots.
- [ ] RK-03 Preview contract: root-space mm polygons + RGBA, capped at about 3500 faces. Use a real z-buffer in the port.
- [ ] RK-04 Gizmos commit on mouse-up only (Δmm = screen delta · axis / scale). Add live ghost feedback.
- [ ] RK-05 Smart resize is per-child bbox remapping with fixed-axis rules (roles, thinnest axis, plinth, legs, manual lock). It is not a uniform scale.
- [ ] RK-06 Make shared definitions unique (root and nested) before editing.
- [ ] RK-07 Keep the role-detection order: manual, then AJ role, then the multilingual name regex.
- [ ] RK-08 Parametric (AJ/GOLA) roots must go through the parametric rebuild and never fall back to scaling.
- [ ] RK-09 Structure operations verify within ±0.8 mm and roll back atomically.
- [ ] RK-10 Add live selection sync (the original has no observers).
- [ ] RK-11 Remove the dead `rk_structure_layout`, `rk_structure_apply_safe` and `auto_open`, or give them UI.
- [ ] RK-12 One transaction per action. Undo/redo depend on the host stack.
- [ ] RK-13 Keep `part_overrides_json` (mm) in sync for the cut-list consumer.

### Room Builder (RB-)
- [ ] RB-01 Store lengths canonically in mm. The original stores raw unitless input, so editing after a unit change corrupts the room.
- [ ] RB-02 Keep the rectangle mitre construction (trapezoids between the outer and inner rectangles).
- [ ] RB-03 Segment walls need a proper polygon offset (line intersection) at corners.
- [ ] RB-04 Segment angles are absolute headings (0 = +X). Auto-close, find winding by signed area, and offset inward for "outside" or outward for "inside".
- [ ] RB-05 Walls run z 0..H. Offset moves slabs only. Ceiling from H + off to H + off + T; floor from off − T to off.
- [ ] RB-06 Make floor placement consistent across create, segments and edit.
- [ ] RB-07 Honour `slab_from` (inside/outside footprint) for every slab.
- [ ] RB-08 Store openings as parametric hole records so an edit does not wipe them.
- [ ] RB-09 Use the full instance-path transform when picking walls for openings.
- [ ] RB-10 Define left/right relative to the viewer, and choose edge- or centre-based distance explicitly.
- [ ] RB-11 Give door and window real types, with a default sill per type (door 0, window ≈ 900).
- [ ] RB-12 Edit must rebuild the same shape (store L/W and segments for every room).
- [ ] RB-13 Tag segment walls with `type=wall`. Complete the English strings.
- [ ] RB-14 Parse numbers in the selected unit, not through the host model-unit parser.

### Offer Pro (OF-)
- [ ] OF-01 Keep the `database.json` entity model (or SQLite with the same tables) and atomic writes.
- [ ] OF-02 Compute totals on client and server with identical 2-decimal rounding and clamps.
- [ ] OF-03 Keep cost, profit and margin off every customer document.
- [ ] OF-04 Product "margin" is markup on cost; offer "margin" is profit ÷ net. Label them differently.
- [ ] OF-05 Number documents per year (`OF-` / `FP-YYYY-NNNN`) inside a transaction.
- [ ] OF-06 Versions are immutable snapshots, ≤ 30 per offer. Archive the current copy before both save and restore.
- [ ] OF-07 Make the axis mapping configurable (SketchUp import uses W = Y, D = X).
- [ ] OF-08 A non-SketchUp import needs a feed with `path:` / `name:` keys, ArmendiLibrary metadata and bounding boxes.
- [ ] OF-09 The code-substring catalogue match can give false positives. Add confidence plus a manual confirm.
- [ ] OF-10 The print shows "-" for the global discount and omits the net after discount. Fix this.
- [ ] OF-11 Add new pricing features: edge metres, hardware, labour, area-priced board lines (BOM m² can feed them).
- [ ] OF-12 Use one ledger function. JS and Ruby treat refunds differently and sort in opposite date orders.
- [ ] OF-13 One print template with sq/en/de labels × 3 themes. Generate PDF with headless Chromium or WebView2 `PrintToPdf`.
- [ ] OF-14 Store media relative to the data folder (no absolute `file://`). Bind the "Avans €" label to the currency setting.

### Licensing (LIC-)
- [ ] LIC-01 Use a hardware fingerprint (MachineGuid + SMBIOS UUID + CPU id) with a **new** product seed, displayed as a grouped `ARM-` id.
- [ ] LIC-02 Offline signed tokens `AL1.payload.sig` (RSA-SHA256) bound to the PC id. Ship only public keys and support a current + legacy key list.
- [ ] LIC-03 Types 3D/1M/3M/12M/24M/PERM; expiry is required unless PERM; remaining days are rounded up.
- [ ] LIC-04 Keep the clock-rollback guard (`last_seen_at`, 5 min refresh, 12 h tolerance) and the optional signed remote revocation list with offline grace.
- [ ] LIC-05 Check the licence in the backend before every tool command. Expose Show PC ID, Activate (code), Activate (file) and Status.
