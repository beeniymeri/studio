# PROFIN porting status — old AJ suite → PROFIN Studio

Merged from the porting packages (`status-P1…P5.md`, round 2 `status-W1…W4.md`). Each checklist ID from the six reverse-engineering docs is listed once with its best status. Where one package deferred an item to another that then built it under different IDs, the item was re-checked in the code and corrected (marked *verified*).

**393 checklist items** — 28 not applicable (licensing, old template/vertex mechanics replaced by parametric geometry). Of the **365 that apply**:

| Status | Items | Share |
|---|---:|---:|
| ✅ Done | 365 | 100 % |
| ◐ Partial | 0 | 0 % |
| ✗ Not yet | 0 | 0 % |

## By module

| Module | Items | ✅ | ◐ | ✗ | n/a |
|---|---:|---:|---:|---:|---:|
| Architect (ARC) | 6 | 6 | 0 | 0 | 0 |
| Cabinet engine (part 1) (CAB) | 62 | 54 | 0 | 0 | 8 |
| Cabinet engine (part 2: editors, reports, exports) (CAB2) | 50 | 48 | 0 | 0 | 2 |
| Click Change (CC) | 3 | 3 | 0 | 0 | 0 |
| Component Finder (CF) | 20 | 14 | 0 | 0 | 6 |
| CNC studio (CNC) | 68 | 68 | 0 | 0 | 0 |
| Corner families (CRN) | 10 | 9 | 0 | 0 | 1 |
| Component Controller (CTL) | 6 | 6 | 0 | 0 | 0 |
| Wall Decor (DEC) | 5 | 5 | 0 | 0 | 0 |
| Door / front tools (DOR) | 8 | 8 | 0 | 0 | 0 |
| Floor Studio (FLR) | 11 | 11 | 0 | 0 | 0 |
| Licensing (LIC) | 5 | 0 | 0 | 0 | 5 |
| Offer tool (library) (OF) | 14 | 14 | 0 | 0 | 0 |
| Project & Offer (OFR) | 8 | 7 | 0 | 0 | 1 |
| Custom parts (PRT) | 6 | 4 | 0 | 0 | 2 |
| Radius panels (RAD) | 8 | 8 | 0 | 0 | 0 |
| Room builder (RB) | 14 | 14 | 0 | 0 | 0 |
| Component editor / structure (RK) | 13 | 12 | 0 | 0 | 1 |
| Sink module (SNK) | 6 | 6 | 0 | 0 | 0 |
| Under-stairs (STR) | 8 | 8 | 0 | 0 | 0 |
| Suite launcher (SUITE) | 7 | 6 | 0 | 0 | 1 |
| Cabinet dialogs (UI) | 25 | 25 | 0 | 0 | 0 |
| Wardrobe designer (WAR) | 20 | 19 | 0 | 0 | 1 |
| Wall Layout (WL) | 6 | 6 | 0 | 0 | 0 |
| Worktop (WT) | 4 | 4 | 0 | 0 | 0 |

## Biggest remaining gaps


## All items

### Architect

| ID | Status | Note |
|---|---|---|
| ARC-01 | ✅ | ARC-01 Wall tool: chained walls, thickness to the left + Flip side, exact length typed in Measurements, endpoint snap (150 mm) (`view/viewer.js`). |
| ARC-02 | ✅ | ARC-02 Walls store the room-face line a→b + thickness; openings reference their wall (`core/room.js`). |
| ARC-03 | ✅ | Overlap check: after every change, windows/doors that overlap on the same wall give a warning (`openingOverlaps` in `floors.js`). |
| ARC-04 | ✅ | Opening inspector › "Fit a model…" (`openings.js`): a placed unit / group / board or a My library item is turned to match the opening by log aspect ratio, resized to width × height (depth = wall thickness if ticked; grou |
| ARC-05 | ✅ | ARC-05 Floor/ceiling automatic; floor now clipped to the closed room polygon (`modules/floors.js`); room templates in `modules/room-templates.js`. |
| ARC-06 | ✅ | ARC-06 Separate window/door defaults (`OPENING_TYPES`); openings linked to walls and editable in the inspector. |

### Cabinet engine (part 1)

| ID | Status | Note |
|---|---|---|
| CAB-001 | ✅ | Pre-existing: PROFIN uses the same axes and mm. |
| CAB-002 | n/a | CAB-002 / n/a / Index files, template cache and virtual source paths are loader mechanics of the old template library; PROFIN generates its catalogue in memory (now 1,840 items incl. 16 new handleless blind corners) and  |
| CAB-003 | n/a *verified* | Old template JSON loader: PROFIN units are parametric (`build(spec)`), so there are no template files to load (same reason as CAB-002). |
| CAB-004 | n/a | Vertex stretch is not needed: geometry is parametric. |
| CAB-005 | n/a | Cut-size interpolation is not needed: parametric cut list. |
| CAB-006 | ✅ | Box prims with code / role / sorted cut size / edges; the cut row now also carries `grain` and a part `note` from the part override. Face ids are SketchUp-internal (n/a). cabinet.js `cutList`. |
| CAB-007 | ✅ | Production classification (Tools → "Material roles & profiles…", material-roles.js; `productionClass` in materials.js): per role class (melamine-faced chipboard, MDF, coated MDF, HDF, PVC, aluminium…) + thickness, indust |
| CAB-008 | ✅ | Part override `L` / `W` / `T`: the box is scaled from its min corner to the target cut size and a cut blank follows (`scaleToCut`, also in partkit units); plus mat, trims, edges, grain, note, extra `ops`. Part inspector  |
| CAB-009 | n/a | Not applicable: specs are persisted whole. |
| CAB-010 | ✅ | Pre-existing: editing the definition rebuilds it in place. |
| CAB-011 | ✅ | Outer W/H/D locked when the board thickness changes: carcass bounds identical for t = 16/18/22/25 on base, wall, tall, drawer units (tested). Sides [0,t]/[W−t,W], top/bottom anchored to the outer size. |
| CAB-012 | ✅ | `frontLayout()` channel plan: top notch anchored to the carcass top (H − h … H), mid notches centred on their visible gap, profile section h × d / hm × dm per family, width spans the sides — independent of t (plan identi |
| CAB-013 | ✅ | Groove back: depth clamped to t − 2, panel = inner + 2 × depth; BACK_GROOVE ops are generated by machining.js. |
| CAB-014 | ✅ | Shelf count clamped 0…20 (inspector max 20), real inner width with 1 mm clearance, 10 mm back clearance, equal pitch; per-shelf overrides by code. PROFIN codes SHELF-n (old codes are not reused). |
| CAB-015 | ✅ | Legs: margins clamp(10 % W, 45, 90) / clamp(12 % D, 55, 90), 4 or 6 (W > 1000) or a set count 4/6/8 (`legCount`), note above 300 mm. Leg styles stay PROFIN's. "Legs, kickboard & hinges" section (cabinet-tools.js). |
| CAB-016 | ✅ | Kickboard only with legs; setback (`kickSetback`, default 50), thickness 3…40 (`kickT`, default 16), height ≤ leg height (`kickH`). Defaults kept so BOMs do not shift; the old 60 / 18 is two fields away. |
| CAB-017 | ✅ | Generic fillers on every built-in unit and the corner families: `spec.filler = { l, r, top, t, ret, floor, mat }` → FILL-L / FILL-R / FILL-T (+ returns FILL-LR / FILL-RR) in the cut list (role EndPanel, 4 edges). Placed  |
| CAB-018 | ✅ | Handle library now covers every old style and size (round/square bar, T-bar, round/square knob, cup, edge, bow, recessed, tab), with PROFIN codes and finishes. |
| CAB-019 | ✅ | Handle position auto/left/right/centre, custom length (0 = model), rotation snap 0/90/180/270, orientation, per-style geometry; drill spacing follows the length. cabinet.js `addHandle` + "Handle placement" section (door- |
| CAB-020 | ✅ | `HANDLE_DRILL` / `HANDLE_POCKET` ops on the front part (shape above), per handle style: bars / cup = 2 holes at the drill spacing, knob / T-bar = 1, edge / tab = 2 pilots on the inner face, recessed = pocket. |
| CAB-021 | ✅ | `hingeRule: 'classic'` gives the old ≤ 900 / 1500 / 2200 thresholds; the standard rule stays the default so BOMs do not shift; a door's own count wins (CAB-058). `hingeCount()` in cabinet.js. |
| CAB-022 | ✅ | Hinge placeholders on every hinged door: cups (r ≥ 17.5, edge 4.5, depth ≤ 12.5 / T − 2) at preset offsets (default 100, evenly spaced for 3+), arm, mounting plate 4 × 40 × 24 on the side. cabinet.js `hingeParts`. Counts |
| CAB-023 | ✅ | Runner rails as placeholders (role `Runner`, not cut) on the carcass sides for every drawer and inner drawer; BOM pair per drawer with NL. |
| CAB-024 | ✅ | Lift fitting placeholders on both sides for every lift-up (HF: 42 × clamp(0.28 D, 75, 125) × clamp(0.22 H, 90, 190) at min(max(0.56 H, 160), H − mh − 35); others at the flap top) and bi-fold links at the knee (3 at 0.18/ |
| CAB-025 | ✅ | HF pair = zones `fold: 'lower' / 'upper'` with a two-front fitting: the lower front follows the upper one (`follow`), one fitting in the BOM, the handle only on the lower front. |
| CAB-026 | ✅ | Front stack editor (drawer-editor.js "Front stack editor"): rows top → bottom, kind, count, height, one AUTO row (radio), lock, move/remove, + drawer / + door, equalise drawers (unlocked, keeps the total), bottom row = A |
| CAB-027 | ✅ | Handleless stack: per-row "channel above" (`zone.ch`, top row = top channel), top / mid visible gaps (`handleless.gapTop/gapMid`), all on / none / automatic, preset "2 drawers + door, channels". The same notch plan machi |
| CAB-028 | ✅ | Drawer boxes by system: wooden box (unchanged default rule) or metal system (runner kind metal box / system, or `drawerBox.mode`) where only the 16 mm base is cut, sides/back are hardware; deductions 42/20 (preset or fie |
| CAB-029 | ✅ | Front editor (door-tools.js): width/height from anchor X (left/centre/right) and Z (bottom/centre/top), inset 0–100 into the carcass, per-corner round/chamfer/square clamped to min(w,h)/2 − 0.1 with clamp(ceil(r/8),4,18) |
| CAB-030 | ✅ | Door-gap engine: `gapRule()` side/top/bottom/between + side gap of one-door rows, outer gap of door pairs, gap between doors, left/right overrides, joint to neighbours (0–30 mm, clamp noted); overlay or inset fronts (`fr |
| CAB-031 | ✅ | Fridge housings: column editor keeps bottom/middle fronts fixed, top AUTO, refuses < 80 mm. column-editor.js. |
| CAB-032 | ✅ | Oven/microwave columns: lower section, niche heights (595/600/380/455 buttons), fronts in between, top AUTO ≥ 100 mm, total height locked. column-editor.js. |
| CAB-033 | ✅ | Pre-existing appliance zones; P1 added coffee machine and warming drawer. |
| CAB-034 | n/a | Not applicable: handleless geometry is parametric. |
| CAB-035 | ✅ | 14 channel families with real thin-wall sections (wall 1.5, mini 1.4, wide 1.8; inner radius per family), vertical U section, fridge external profile 48.3 × 36.5; finishes aluminium, black, anthracite, white, champagne,  |
| CAB-036 | ✅ | Horizontal channels are machined into the sides (top anchored at the top edge, mid centred on the gap). |
| CAB-037 | ✅ | Notched side contour with rounded inner corners and overlap merge (`notchedSide`, contours.js), top/bottom-edge notches without the return; rendered via `contour`, note + ops on the part. Option "Notch the sides" (off =  |
| CAB-038 | ✅ | Top / front rail set back by the top-notch depth; fixed shelves, shelves and dividers in a notch's height set back; wooden drawer boxes start above a mid channel. |
| CAB-039 | ✅ | Fronts keep the visible gaps (family default, editable); they overlap the profile by (h − gap)/2 around each mid channel; top front at H − top gap − top visible gap. |
| CAB-040 | ✅ | Each channel is one extruded thin-wall section (top C: top flange, back web, lower lip, retaining return; mid C with both returns; top L; double L) — `channelSection()` in contours.js, rendered via `contour`. Machining,  |
| CAB-041 | ✅ | Fridge housings: the vertical channel profile sits outside the carcass side (`handleless.vMount` auto / inside / outside), the door keeps its full width, end panels and fillers move out by the profile; side select mirror |
| CAB-042 | ✅ | Vertical channel options (front-styles.js "Channels & fittings"): side (opening edge / left / right, door hinges opposite), width 12–150, side recess at the front edge, profile depth inset (default = recess), lateral ins |
| CAB-043 | ✅ | Pre-existing: handleless off gives normal fronts. |
| CAB-044 | n/a | Not applicable: parametric. |
| CAB-045 | n/a | Reference SKP masters: not applicable. |
| CAB-046 | ✅ | Seven bedroom wardrobe presets WM-1000-01…06, WM-500-07 (2200 × 600, 1000/500 wide) on the sectioned wardrobe type: divider + shelves, split lower part + shelves, shelf + hanging rail, shelves + 3 drawers, shelves, glass |
| CAB-047 | ✅ | Role material profiles: role materials (carcass, fronts, backs, kickboards, drawer boxes, glass, worktops) + texture mapping saved by name in the project (`room.project.roleProfiles`, saved with the file) or in "my profi |
| CAB-048 | ✅ | Apply role materials or a profile to the selection or every unit (worktops included, wardrobe roles where present); per-part repaints are kept. |
| CAB-049 | ✅ | Handle finish "Same as fronts" (`handle.finish = 'FRONT'`) besides the channel FRONT finish; BOM says "as fronts". |
| CAB-050 | ✅ | Automatic edges by role (fronts / end panels / fillers all round, carcass + shelves front edge, backs none); "Automatic edges" per unit and Tools › "Automatic edge banding on every unit" remove part edge overrides. |
| CAB-051 | ✅ | Batch edge editor "Edge banding per part" (cabinet-tools.js): tick parts (or Fronts / Carcass / Shelves / Drawers / All), set L1 / L2 / W1 / W2 to keep / automatic / none / 0.4 / 1 / 2 mm, one undo step; stored as part o |
| CAB-052 | ✅ *verified* | Panel labels with Code-128B and hashed part IDs — js/production/labels.js, barcode.js (P2). |
| CAB-053 | ✅ *verified* | Project record with PRJ- numbering, client, order — js/modules/project.js (P4). |
| CAB-054 | ✅ | "Units list" report tab (cabinet-tools.js): every placed unit (groups opened) with type, W × H × D, legs, boards, back, fronts, style, grip, gaps, hinges, runners, parts, edits, X/Y/Z, rotation, totals. |
| CAB-055 | ✅ | Pre-existing placement tools. |
| CAB-056 | ✅ | Pre-existing transforms / duplicate / arrange. |
| CAB-057 | ✅ | Pre-existing open/close and front tags. |
| CAB-058 | ✅ | Per-front hardware in the Front editor: opening (as unit / left / right / fixed), hinge type, count (0 = auto), top / bottom hinge offsets, "Hinges to the whole row"; drawers pick their own runner. BOM rows per hinge typ |
| CAB-059 | ✅ *verified* | 31 machine profiles, the same count as the old registry — js/production (W2). |
| CAB-060 | ✅ | Library bridge: Tools › Export library items (pick items → `PROFIN_LIBRARY` .json) / Import library items (validated: known kinds, group children present, name clashes renamed). `library-tools.js`. |
| CAB-061 | ✅ | Ten base colours (`BASE_COLOURS`, folder "🔒 Base colours" in My materials) that cannot be deleted or renamed and can be used for any board role; "Base colours" / "My library" are reserved folder names. Folders and previ |
| CAB-062 | ✅ | Nesting groups use the physical board identity (`panelIdentity`): canonical material name (role words and "18 mm" stripped) + texture / colour / decor + thickness (2 dp). In REAL mode it is the machine material + thickne |

### Cabinet engine (part 2: editors, reports, exports)

| ID | Status | Note |
|---|---|---|
| CAB2-001 | ✅ *verified* | Nesting engine (MaxRects/guillotine, best-of, grain, kerf, trims, offcuts) — js/modules/nesting.js (P5). |
| CAB2-002 | n/a *verified* | BOM overlay pipeline: replaced by per-part overrides on one parametric source (same reason as PRT-05). |
| CAB2-003 | ✅ | Cut list L ≥ W, thickness by nominal. P1 blanks (`cut`) keep this order. |
| CAB2-004 | ✅ | Profiles are hardware (metres) and never board parts; one prim per channel (`…-W`), so the profile cutting list counts exactly one piece per channel. |
| CAB2-005 | ✅ | Vertical-channel side recess shortens the side on the channel side (production depth D − recess) before part trims; noted on the part. |
| CAB2-006 | ✅ | Same identity drives nesting groups, the saw cut lists' material table (PTX / Biesse XML / boards CSV), BOM, requirements and the material report. |
| CAB2-007 | ✅ | Production-material mode in `room.production`: REAL swaps material / thickness per role (carcass, fronts, backs, drawer boxes, kickboards, fillers) before every saw / CNC export (cut lists, PTX, XML, CSV, boards, barcode |
| CAB2-008 | ✅ | Machine material aliases `material/decor/T.TT` → machine name, fallback `material/*/T.TT`; per machine id (default holzher_cut85); names from an imported .hhm / .xml / .csv / .txt material list. |
| CAB2-009 | ✅ | `cutListData(job)`: every panel line per unit (1-based position) with production material, edges, edge metres, grain, changed flag and that panel's CNC ops, followed by the unit's hardware lines (not nestable). It feeds  |
| CAB2-010 | ✅ | Edge banding tab: L-edges count length, W-edges width, by band × board decor, +10 %. |
| CAB2-011 | ✅ | Profile bars: first-fit decreasing, 3 mm kerf only between cuts, stock 2350/3900 (vertical 2350/2550). |
| CAB2-012 | ✅ | New exports in the column orders of doc 02 §3, with English headers: Cut list CSV (incl. hardware + CNC ops), BOM CSV, Summary cut list CSV (identical parts merged by size, board, grain, edges and ops; "Left / right side |
| CAB2-013 | ✅ | Per-copy barcodes (`-C01…`) in JSON, labels and barcode map. |
| CAB2-014 | ✅ | Nesting-layout DXF: sheets side by side with a 250 mm gap, layers SHEET / PART / INFO, sheet text, cut-order labels, LF line ends, `%.3f`. Part DXFs: batch, one file per physical copy (`0001_<code>_01.dxf`, no header); m |
| CAB2-015 | ✅ | CNC front catalogue as data: 185 PROFIN models in 23 families (frames, double/triple frames, shaker pockets, split panels, grids, soft/double arch, cathedral, diamond, cross, lines, diagonal, slats, chevron, combined, dr |
| CAB2-016 | ✅ | Web app: the known front rectangle is used directly. |
| CAB2-017 | ✅ | Groove depth ≤ clamp(0.28·T, 0.8, 4), pocket ≤ clamp(0.48·T, 1, 9), adaptive line pitch, split ratio clamp 0.08–0.92, arch / cathedral pockets; rect grooves are real relief, shaped pockets real relief via contour halves, |
| CAB2-018 | ✅ | Parametric: a style that does not fit falls back to a slab, so there is no partial state. |
| CAB2-019 | ✅ | Lossless: the style is a spec field. Removing it = slab. |
| CAB2-020 | ✅ | Relief uses the door's front material and its per-part override. |
| CAB2-021 | ✅ | Front editor sizes set the cut blank (sorted L/W at the front thickness). |
| CAB2-022 | ✅ | Heights ≥ 10, ≤ 12 rows, one AUTO via the editor, overflow refused (only when it gets worse), gaps 0–30; drawer runner pairs = drawer rows. |
| CAB2-023 | ✅ | Follower movers in the viewer (viewer.js `template`: a mover with `follow` hangs in its parent's group, relative angle): HF lower front folds under the upper one; folding L-corner doors (cornerL, cornerL2 fold) — door B  |
| CAB2-024 | ✅ | Hinge side order: per-front setting → vertical channel → pair split → unit hinge side → left. |
| CAB2-025 | ✅ | Pre-existing selection → inspector. |
| CAB2-026 | ✅ | Merged sources in My materials: base colours (built in) + this project's materials + "★ My library" (browser, every project); keep a material in the library with ★, "Use" copies it into the project; dedupe by name, use a |
| CAB2-027 | ✅ | Texture mapping per role saved on the unit (`spec.texMap[role] = { dir, mode, scale }`) and in profiles; the viewer maps box faces accordingly (viewer.js uses `texMapFor`). |
| CAB2-028 | ✅ | W1 did handle FRONT in the core builder; now also in partkit units (corners etc.), the folding L-corner and the core "Look" selector. |
| CAB2-029 | ✅ | Pre-existing worktop/sink accessories. |
| CAB2-030 | ✅ | Packing: density table, +40/+40/stack + 20 + 2 mm, gross = net·1.06 + 0.4, PKG ids, categories. |
| CAB2-031 | ✅ | Assembly steps by role groups; connector counts from real machining (formula fallback). |
| CAB2-032 | ✅ | Tools/File → *Shop drawings (PDF)*: one landscape sheet per unit (selected or all) on a fixed grid — header, front view / section A–A / top view at one scale with dimension chains (W, heights, front heights and widths, d |
| CAB2-033 | ✅ | View menu / Tools → *Exploded view*: animated in the 3D viewer for the selected units (or all), *Explode further / less*; offsets per role as doc 02 §2.14 (sides ±260, back +260, bottom −220, top +260, fronts −300 + n·35 |
| CAB2-034 | ✅ | Same: all 34 saw / beam-saw / optimiser profiles of the old registry, with PROFIN wording, are listed in CNC settings and the CNC workspace; the generic CSV is always available. |
| CAB2-035 | ✅ | Cut Rite PTX-style (HEADER 1.06, JOBS, PARTS_REQ, BOARDS, MATERIALS 23 fields, CRLF) — compatible-style. |
| CAB2-036 | ✅ | Biesse-style OSI cut list XML (EdgingCode 1-4), no PROGRAM/Chk — compatible-style. |
| CAB2-037 | ✅ | HHA strict replay from the user's sample: header / setup kept, E-records per row with the edge-mask template (nearest Hamming), tokens 2/5/6/7/8/10/11/41 (+23 when the sample mirrors qty), number format of the sample, M- |
| CAB2-038 | ✅ | NCR replay with native scale (10 when sheet ≥ 10000): date, job, sheet size, I-records cycled, s/o/C qty (S only when learned dynamic); A0/K0 layout only for the identical cut list, otherwise refused. |
| CAB2-039 | ✅ | CUT 85 package = HHA + NCR per material + Error.txt (template copy or UTF-8 BOM only) + README, as ZIP. |
| CAB2-040 | ✅ | Template originals stored byte for byte (base64) with SHA-256 and re-verified; only generatable formats are written, static / binary files never copied. Limited by browser storage (refused with a message when full). |
| CAB2-041 | ✅ | Learn from a CSV / TXT / TSV sample: delimiter, multilingual header aliases (EN/SQ/DE/FR/IT), length + width required, constant columns replayed, number format kept. |
| CAB2-042 | ✅ | XML learning also finds context values outside the part records: board / sheet / material elements (material, decor, thickness, sheet length / width) and the job / project name. The writer fills them from the first part  |
| CAB2-043 | ✅ | Boards CSV (+ machine material) and barcode map inside the job package with a README. |
| CAB2-044 | ✅ | `legacy-import.js`: V5 project files (Tools › Import previous-plugin project, or File › Open). Units mapped by template code family (base/drawers/wall/tall/sink/oven/island/open/corner/L-corner/wardrobe, appliance housin |
| CAB2-045 | ✅ *verified* | Offers stored with the project: discounts, transport, installation, VAT, advance — project.js (P4), offer-tools.js (W4). |
| CAB2-046 | ✅ | Tools/File → *Production set (PDF)*: one A4 (or A3) sequence — cover (project no., client, location, totals, 3D isometric of the project, contents), plan, wall + island elevations, wardrobe sheets, unit index (≤34 rows,  |
| CAB2-047 | n/a | Not applicable (browser storage). |
| CAB2-048 | ✅ | Nothing to port. |
| CAB2-049 | ✅ | UI strings are English with Albanian via `register.sq`. No old texts were copied. |
| CAB2-050 | ✅ | Tools → **Production reports…**: Production requirements, Summary cut list, Material report, CNC operations, Sheet layout (KPIs + optimiser page, parts pages of 28 lines, one page per sheet with edges, R90, grain mark an |

### Click Change

| ID | Status | Note |
|---|---|---|
| CC-01 | ✅ | CC-01 Quick swap cycles `(i+1) % n` per family, a new object starts at 0 (`main.js` quickSwap/setVariant). |
| CC-02 | ✅ | CC-02 Swap keeps the instance transform; with nothing selected it starts placement (`main.js`). |
| CC-03 | ✅ | CC-03 Missing .skp assets replaced by procedural families (`core/accessories.js` FAMILIES). |

### Component Finder

| ID | Status | Note |
|---|---|---|
| CF-01 | n/a | CF-01 Licensing: not applicable (not ported, by design). |
| CF-02 | ✅ | CF-02 One canonical id `<kind>:<key>` (`lib:<name>`) for favourites, recents and usage counts. |
| CF-03 | ✅ | CF-03 Size filters are labelled and applied in mm (no 10× bug). |
| CF-04 | ✅ | CF-04 Real scale: PROFIN textures always map at real size ("mm across"), and the manager can rescale them. |
| CF-05 | ✅ | CF-05 Tokenised AND search (`matches()` in `library-tools.js`). |
| CF-06 | ✅ | Arrow keys move through the Add list while typing in the search, Enter places the highlighted item, Esc clears. |
| CF-07 | ✅ | CF-07 The PROFIN paint tool already routes the surface role to the cabinet field; Alt paints one part only. |
| CF-08 | n/a | CF-08 .skm previews: not applicable (photos are imported as JPEG data and shown directly). |
| CF-09 | ✅ | CF-09 Single-page app: every list re-renders after any change. |
| CF-10 | ✅ | No row cap any more: the Add list is a virtual list (`ui/vlist.js`, used in `panels.js renderCatalog`) — every match is listed, only the rows in view (+10) are in the DOM, padding stands in for the rest; catalogue thumbn |
| CF-11 | ✅ | CF-11 Item providers: PROFIN `entries()` kinds (cab/board/acc/opening/lib) plus `REGISTRY.catalog` for modules. |
| CF-12 | ✅ | CF-12 Collections are explicit catalogue categories (data), so no keyword-regex tables are needed. |
| CF-13 | ✅ | CF-13 Favourites (☆), Recent and "Most used" chips are implemented; unused collections are dropped. |
| CF-14 | n/a | CF-14 Admin PIN: not applicable. |
| CF-15 | n/a | CF-15 Remote library packs / Drive sync: not applicable. |
| CF-16 | n/a | CF-16 Library update mirror mode: not applicable. |
| CF-17 | n/a | CF-17 Hard-link backups: not applicable. |
| CF-18 | ✅ | CF-18 Filters use definition sizes (spec w/h/d, library item bbox), never rotated world bounds. |
| CF-19 | ✅ | CF-19 Theme and language have one store each (`profin-theme`, `profin-lang`), already in PROFIN. |
| CF-20 | ✅ | CF-20 Painting a unit routes to its spec role (front/body/back/kick/glass), already in PROFIN `paint()`. |

### CNC studio

| ID | Status | Note |
|---|---|---|
| CNC-001 | ✅ | Typed ops per physical panel (unit definition + panel code); generated base + persisted manual edits (`def.cnc`, schema PROFIN-CNC-EDITS/1). |
| CNC-002 | ✅ | TOP/BOTTOM/LEFT/RIGHT/FRONT/BACK, X = length, Y = width, origin lower-left of TOP. |
| CNC-003 | ✅ | Edge ops: x along the edge, y in the thickness (T/2). |
| CNC-004 | ✅ | Panels turned at an odd angle get their own U/V/T frame from the local box. `panelToWorld` / `worldToPanel` (rotX → rotZ → pos, as in the viewer) are used by face / edge hole projection, contact scoring and the 3D view.  |
| CNC-005 | ✅ | 42 op types as data (+ `DOWEL_FACE`), own English labels. |
| CNC-006 | ✅ | 42-tool library with starter recipes; `tool` (library) vs machine ATC slot kept apart. |
| CNC-007 | ✅ | AUTO face / tool / position from geometry; per-op tool override (AUTO or a library tool) and per-group tool override in the process profile. |
| CNC-008 | ✅ | `OP-` ids plus a feature id on every op. `FT-<10 hex>` covers one physical feature, so a connector's three ops share it. Front decor uses `FRONT-<model / style>-<10 hex>`. The ids go into the CSV `FEATURE_ID`. Part ID `P |
| CNC-009 | ✅ | Identity = unit position + prim code, so duplicate codes never collide. |
| CNC-010 | ✅ | Manual add / move / delete / field override stored per panel in `def.cnc` with a revision counter, replayed on every job build (edits.js `applyEdits`); stale edits (target op gone) reported, never applied. Saved with the |
| CNC-011 | ✅ | Every edit = one `model.op` (single undo step); an error inside the edit aborts the whole step. |
| CNC-012 | ✅ | System 32 rows carry `pair` (`S32-<10 hex>`, one per cabinet: both sides × front / rear rail), `rail` FRONT / REAR, `assemblyFace` INTERIOR and `sideIndex`. The audit warns when a pair lacks a rail. |
| CNC-013 | ✅ | Regeneration replaces everything (no stale ops). |
| CNC-014 | ✅ | Hinge side from the door's real pivot (mover); no carcass board behind → warning, no plate holes. |
| CNC-015 | ✅ | Cups come from the engine's per-door `HINGE_SYSTEM` data: cup centres, Ø and depth. So cups = 3D = hardware list, and plate holes follow the same heights. Without that data, the engine's hinge placeholders are used, then |
| CNC-016 | ✅ | Plates on the matching side/divider, 37 mm from the door-side edge, 2 holes 32 mm apart (configurable). |
| CNC-017 | ✅ | Cam housing + edge bore + bolt pilot share one `CN-` link id with roles. |
| CNC-018 | ✅ | Cam at B from the joint edge, edge bore at mid-thickness, pilot projected through the contact plane. |
| CNC-019 | ✅ | `edgeContact` / `bestContact` score an edge against a board: distance to its face + 5 × misalignment, usable below 30. Mouse placement picks the edge by click distance + contact penalty (0 on a joint edge, 1.5 × score, o |
| CNC-020 | ✅ | Deterministic generated ids; mouse / manual ops get unique `OP-M…` / `CN-M…` ids per click. |
| CNC-021 | ✅ | Design first: machine limits (missing face, no horizontal unit) are set-up warnings that name the station needed. A connector op with a geometry error blocks the save: the workspace undoes the edit and says why. |
| CNC-022 | ✅ | Read-back after every write: the unit is rebuilt and every connector link must have all its roles (cam 3/3, dowel 2/2) or the step is undone (workspace `commit`). |
| CNC-023 | ✅ | Linked move: dragging any op of a cam connector (cam + edge bore + bolt pilot on the mate) or dowel pair moves the whole group along the joint edge, mate positions mapped through world axes; bounds checked before saving. |
| CNC-024 | ✅ | Health audit (audit.js): ids/size/material, op validation, connectors complete / missing / duplicate / orphan, hinge cups vs plates per door, shelf rows in pairs, machine faces, tools not on the machine, stale edits, swi |
| CNC-025 | ✅ | 5 factory recipes (workshop B34, Häfele B34/B24, Hettich Twister/Rapid) flagged VERIFY_HARDWARE; no user presets. |
| CNC-026 | ✅ | `BACK_GROOVE` ops carry `refEdge` (LONG_EDGE_1/2, or SHORT_EDGE_1/2 along Y), `rearOffset` and `endClearance`, defaults 10 / 5. The side panel edits them; `backGroovePlace` recomputes x / y / length. The same parameters  |
| CNC-027 | ✅ | Handleless-channel notches change the outline (corner or edge bite), through, compression cutter. |
| CNC-028 | ✅ | `panelOutline()` feeds DXF, SVG, JSON and the G-code contour. |
| CNC-029 | ✅ | Front decor router ops from the front styles: shaker pocket, raised (ring pocket + ball-nose bevel), routed line, V / fluted grooves, shaker + grooves, J-pull grip rebate, and the 185 CNC models (`cncLayout` relief faces |
| CNC-030 | ✅ | Front decor face mode AUTO / FRONT (the visible face) or BACK (the inner face), set per unit in the auto plan; ops record `frontSurface`. A J-pull grip stays on the inner face. After an edit, the workspace reads back eve |
| CNC-031 | ✅ | CNC workspace → **Auto plan** per unit: shelf pins, connectors (both / cam / dowel / none), hinge cups, plates, back grooves, handleless notches, handle / runner / lift holes, LED, front decor and its face. **Preview** s |
| CNC-032 | ✅ | `recipes.js` + **Recipes** tab, 11 built-in recipes: System 32 pair, handle pair, back groove, runner row, LED slot, housing, cable outlet, ventilation slots, hinge cups, dowel pair, pocket. Each takes parameters, an anc |
| CNC-033 | ✅ | Saw profiles added as data: 34 `SAW_PROFILES` (maker, family, models, kind, bridge class, bridge), merged into `MACHINES`. That gives 63 machine profiles, 36 of them saws. Formats per bridge class; HOLZ-HER Cut 85 is tem |
| CNC-034 | ✅ | CAM catalogue (16 programs, reference only, DXF bridge), 17 tool strategies, cutting data per material class (chipboard, MDF, plywood, solid wood, HPL, acrylic, aluminium, stone = not routable) via chip load; process.js, |
| CNC-035 | ✅ | Native CIX/BPP/MPR/PGM/HOP/TPA/SBP listed, never generated. |
| CNC-036 | ✅ | R12 ASCII DXF, `<TYPE>_D<Ø>_Z<depth>_<FACE>` layers, sanitised ≤ 80. |
| CNC-037 | ✅ | Per-face DXFs + FACE_DXF_MAP.csv (machine formats + job package). |
| CNC-038 | ✅ | 30-column operations CSV. |
| CNC-039 | ✅ | ISO G-code extended: tool change (T M6 or manual M0), S/F, setup 2 for the bottom face (Y mirrored, M0), multi-pass grooves, outer contour for notched panels; edge ops listed as comments. |
| CNC-040 | ✅ | Job package as one ZIP: per-panel DXF, face DXFs + map, G-code, JSON, ops CSV, barcode map, boards, queue, process profile, audit, README, manifest JSON + MANIFEST_SHA256.txt. |
| CNC-041 | ✅ | `setupSheetHTML`: machine, controller, zero point / coordinate transform, drill bank and tool-changer slots (with what the job uses), tools the job needs ("load it"), process order, boards, and one line per panel with it |
| CNC-042 | ✅ | Test piece 300 × 200 × 18 (hole row, mark hole, groove, pocket, edge bore) as ZIP with README / DXF / CSV / JSON / G-code — Tools → Export CNC test piece, workspace button. |
| CNC-043 | ✅ | CNC workspace (advanced) → **Head** tab. Fixed spindles: on/off, id, bank V_X / V_Y / V_SINGLE / H_X / H_Y / H_SINGLE, offset, tool, Ø, role. Add V/H X/Y spindles, presets (single, bank 10, bank 17, generic 5 × 32), clea |
| CNC-044 | ✅ | Biesse-style 5+5 Ø5 banks, Ø15 single, horizontal Ø8 X/Y, ATC T01–T05. |
| CNC-045 | ✅ | Machine-unit routing with Ø ± 0.26 (shown per op). |
| CNC-046 | ✅ | Simulator plan: cycles per hole or per gang (bank of 5, pitch 32/64 → 5/3 holes at once), source boring head / horizontal head / tool changer, optimise by source → tool → face. |
| CNC-047 | ✅ | Timed state machine SETUP (turn-over) / TOOL_CHANGE / HEAD_SELECT / MOVE / CUT / RETRACT / HOME with rapid / feed / plunge times → per-panel and whole-job time estimate. |
| CNC-048 | ✅ | Play (resumes), pause, stop, step ◀ ▶ per cycle, timeline slider, speed 1–64×, HUD (stage, op, tool, slot, gang, cycle n/N, holes, time, tool changes). |
| CNC-049 | ✅ | `panel3DSVG` (simulator 3D view): edge bores are horizontal tunnels from the edge, as deep as the bore. With the playback running, the current tunnel grows, the current path is drawn up to the head, finished cycles are s |
| CNC-050 | ✅ | CNC workspace → **Cabinet 3D** tab (`cabinet3d.js`). Shows every panel of the selected unit as a box; turned panels use their own transform. The active panel is red, panels with machining are blue, fronts are see-through |
| CNC-051 | ✅ | 2D editor: pick within 30 px, drag with snap, edge bores slide along their edge, re-validated + read-back on drop (editor2d.js + edits.js). |
| CNC-052 | ✅ | Mouse connector: ghost on the nearest joint edge, snap free/1/5/32, click = new connector cloned from the nearest one on that edge (both panels), stays in placing mode until "Select / move". |
| CNC-053 | ✅ | After each edit only the edited unit is rebuilt, at once (every copy of it gets the new panels). The full job is rebuilt about 0.7 s later. The active panel is kept by unit + panel code. |
| CNC-054 | ✅ | Validation as in the spec: invalid panel size, depth ≤ 0, face depth > T + 0.5 unless through, Ø ≤ 0, holes outside the panel / edge / thickness, groove width / length ≤ 0 or outside, pocket ≤ 0 or outside, arc radius ≤  |
| CNC-055 | ✅ | Process groups on/off and order in the profile; switched-off ops stay in the design, left out of G-code / queue / simulation / package. |
| CNC-056 | ✅ | Per-group parameters: tool override, feeds from tool recipe / CAM catalogue / manual (feed, plunge, rpm), allowance, Z offset, step %, compensation, entry, direction — used by G-code, simulator, queue. |
| CNC-057 | ✅ | Machine coordinate transform (origin corner, mirrors, rotation 0/90/180/270, axis signs) in the process queue, and in the G-code when "apply to G-code" is on; DXF stays panel-local. |
| CNC-058 | ✅ | CNC settings → "Block CNC exports while the CNC audit finds errors" (on by default). DXF, JSON, G-code, CNC files in Machine formats and the job package stop with the error list. Saw cut lists and production lists stop o |
| CNC-059 | ✅ | Connector completeness + cup/plate check in the audit. |
| CNC-060 | ✅ | Layer parser (PROFIN layer names, Z/D/C/W tokens, drilling / side drilling / groove / pocket / contour words, ABF-style aliases) with layer audit; edge-face sheets recognised; no geometry guessed from unknown layers. dxf |
| CNC-061 | ✅ | Learning lab per machine: sample roles, byte-exact copy (≤ 256 kB, base64) + SHA-256, format guess, markers, known-value line hits, fixed / variable lines over ≥ 2 samples; ISO samples teach a dialect (header, footer, to |
| CNC-062 | ✅ | Reference folder import (folder picker, extension allow-list, ≤ 500 files, ≤ 100 MB, multilingual filename → role) + DXF reference import of a panel compared with the generated one; missing holes can be added as manual o |
| CNC-063 | ✅ | Ladder DRAFT → SAMPLE_PARSED → STRUCTURE_VERIFIED (automatic) → CAM_VERIFIED → MACHINE_TESTED (operator, needs full role coverage); saw templates UNVERIFIED → TEMPLATE_MATCHED → STRUCTURE_VERIFIED → MACHINE_TESTED. |
| CNC-064 | ✅ | Simple mode (editor, simulator, audit, short op list) / Advanced mode (process, materials, lab, saw templates, DXF reference, CAM, full op fields, tool override, count/pitch, skip flag); remembered per browser. |
| CNC-065 | ✅ | Scan field (USB scanner types + Enter): copy barcode, base barcode, Part ID or P<pos>-<code> opens that panel (identity, ops, editor). Does not select the 3D unit on purpose (the Delete key would act on it). |
| CNC-066 | ✅ | Machine-level config (process profile, lab, templates, aliases) per machine id in this browser; project data in the model. |
| CNC-067 | ✅ | UI strings registered via `register.sq`. |
| CNC-068 | ✅ | Recipes, runner pattern and feeds marked "verify". |

### Corner families

| ID | Status | Note |
|---|---|---|
| CRN-01 | ✅ | Data-driven families (kind, side, layout, installation, handle or handleless source) — new handleless blind corners 900/1000 × L/R × door / 2 drawers + door in anthracite or black (top channel, notched sides, set-back tr |
| CRN-02 | ✅ | CRN-02: `W = side + door + gap + post + blind`; mins blind 50 / post 10 / door 50; gaps 0–20. The left variant is a mirror. A live check line turns red when off by more than 1 mm. |
| CRN-03 | ✅ | Scopes as fields: door (W follows), blind / post / gap (door adapts), total W (door absorbs); added front side gap, front setback and blind panel offset. Rebuilds keep part codes. |
| CRN-04 | n/a *verified* | Per-template span coefficients: every corner span follows W parametrically. |
| CRN-05 | ✅ | CRN-05: base corners use two top traverses (depth clamped 60–min(D/2-5,160)). Wall corners keep a full top and have no plinth. |
| CRN-06 | ✅ | CRN-06: the 90° return post sits outside the front at the post's blind-side end, with length/thickness/offset clamps. |
| CRN-07 | ✅ | CRN-07: the 120×18 link strip (t..H-t) sits behind the post. With drawers it becomes a full-depth runner support panel. |
| CRN-08 | ✅ | Corner shelves 0–12 with a shelf depth field (default D − 10); L / folding corners get segment pairs A + B, blind corners shelves per door zone. |
| CRN-09 | ✅ | CRN-09: done in the `stairs` type (sloped and stepped). |
| CRN-10 | ✅ | CRN-10: corner fittings appear only as BOM rows, with notes when the unit or door is narrower than the minimum. |

### Component Controller

| ID | Status | Note |
|---|---|---|
| CTL-01 | ✅ | CTL-01 Selection-driven inspector section for one or many items. |
| CTL-02 | ✅ | CTL-02 Step move (default 10 mm) on world axes, 90° rotation (about the selection centre). |
| CTL-03 | ✅ | Centre-Z align added (`arrange.js`, multi-selection). |
| CTL-04 | ✅ | Parallelize: the others turn parallel to the first selected, or one item parallel to the nearest wall, about its own centre (size and handedness kept); "Back to the wall" also slides it against the wall face. |
| CTL-05 | ✅ | Chain copy front / back / down and AUTO (first free side: right, left, top) besides the existing left/right/up. |
| CTL-06 | ✅ | CTL-06 Make group (G); every action is one undo step. |

### Wall Decor

| ID | Status | Note |
|---|---|---|
| DEC-01 | ✅ | DEC-01 Area on a wall (x along the wall, z up, decor in front); slat count/pitch/centring as before. |
| DEC-02 | ✅ | DEC-02 “Fill — trim the last” really trims; openings are cut out (10 mm clearance) and subtracted from the area. |
| DEC-03 | ✅ | `decor.js`: slats/battens at any angle (quick 0/90/±45/±30) and layouts straight / alternating depth / V / inverted V, cut to the area and around openings (prisms); 3D tiles with grid / brick / ⅓ / diamond layouts, free  |
| DEC-04 | ✅ | DEC-04 Numeric inputs; a gap of 0 stays 0. |
| DEC-05 | ✅ | Decor library of 160 named PROFIN presets in 11 categories (wood slats, fluted, acoustic slat panels, 3D, acoustic geometric, perforated, WPC, rattan/cane, upholstered, stone/marble, mixed) with drawn SVG thumbnails, sea |

### Door / front tools

| ID | Status | Note |
|---|---|---|
| DOR-01 | ✅ | `frontList(S)`: every front by code (DOOR-r-k, DF-n), kind, size, thickness, edited/off state; listed in the Front editor. |
| DOR-02 | ✅ | Doors per row 1–6 with leaf widths from a list ("Door widths" in the stack editor, `zone.widths`): the last door takes the rest, fewer values share it, a list that does not fit is refused with a message (`leafSpans`). Ho |
| DOR-03 | ✅ | Per front: shift X / Z (`ox`, `oz`), set into the carcass (inset), opening pair / left / right / fixed, hinge count and offsets (CAB-058). |
| DOR-04 | ✅ | Convert a door row into 2–6 drawers ("Split into drawers…" in the stack editor); box height = min(class, fh − 24) ≥ 50, depth from the runner. Inner drawers behind doors (`zone.innerDrawers`, `innerH`) with spacer pairs. |
| DOR-05 | ✅ | Per-front off (◉/◌) leaves the front, its hinges and handle out of the model, cut list and BOM; "Reset this front" / "Reset all fronts". Parametric, so no snapshot is needed. |
| DOR-06 | ✅ | Same editor as CAB-029; "Corners + inset to all fronts" copies the style; quick corner sets top/left/right/bottom/all/none with round / chamfer 45° / square and a size. |
| DOR-07 | ✅ | CNC frame-and-panel catalogue (see CAB2-015/017): frames [inset, width, depth], splits [axis, ratio, width, depth], pockets rect/arch/double arch/cathedral, motifs; depth limits 0.28T / 0.48T. Toolpath descriptors are in |
| DOR-08 | ✅ | DOR-08: aluminium-frame glass doors are frame and pane parts on the door's mover, so they animate together; the pane is in the cut list as Glass. |

### Floor Studio

| ID | Status | Note |
|---|---|---|
| FLR-01 | ✅ | Free floor areas (`floors.js` + `pick-tool.js`): draw any outline or a 4-point area on the floor in the 3D view (grid + right-angle snap, Backspace, Enter/double-click, close on the first point, crossing outlines refused |
| FLR-02 | ✅ | 24 patterns: new ¼ offset, book-matched, ⅓ offset (ashlar), diagonal 30°/60°, checkerboard (two-tone), mosaic grid, random, quarter turn, hexagons, modular (4 sizes), basket weave, windmill — each with texture, seamless  |
| FLR-03 | ✅ | FLR-03 Each piece is clipped once against the whole room polygon (one area per cut piece) for the quantities. |
| FLR-04 | ✅ | Full-piece threshold 0.9995 kept; "Real pieces" build limited to 5 000 pieces (above that the floor falls back to the pattern texture = proxy, with a warning; quantities stay exact); the Floor Studio preview draws at mos |
| FLR-05 | ✅ | FLR-05 Auto waste, max with manual, boxes ceil, purchased, m²/box/piece pricing, labour on net — `layoutStats`. |
| FLR-06 | ✅ | FLR-06 “Optimise start”: 5 start offsets ranked by waste then largest smallest cut, top 3 with “Use”. |
| FLR-07 | ✅ | Floor Studio › Floor in 3D: "Real pieces" — one prism per plank/tile, clipped to the outline minus holes, in the piece's own frame; a photo material (your own, imported) spans exactly one piece (uv scaled to the piece),  |
| FLR-08 | ✅ | FLR-08 Expansion gap applied as an inward offset in the stats; smallest-cut warning against “Smallest cut allowed”. |
| FLR-09 | ✅ | Skirting: 12 profiles (5 existing + flat tall, bullnose, ogee, shadow gap, aluminium, tile, stone as [depth, height] fraction polygons), side A (room face) / side B (other face of the wall), gap from the wall, rise above |
| FLR-10 | ✅ | `floor-presets.js`: 124 named presets in 11 categories (laminate, parquet, herringbone, chevron, vinyl, porcelain, stone, marble, mosaic, carpet, outdoor) = finish × format (size, pattern, joint, €/m², m²/box), 10 new fl |
| FLR-11 | ✅ | Floor tab → "Download HTML report" (stand-alone page: plan image, quantities, cut pieces, skirting, cost); stats are stored with the parameters when Floor Studio applies. |

### Licensing

| ID | Status | Note |
|---|---|---|
| LIC-01 | n/a | LIC-01 Hardware fingerprint: not applicable (licensing is not ported). |
| LIC-02 | n/a | LIC-02 Signed tokens: not applicable. |
| LIC-03 | n/a | LIC-03 Licence types: not applicable. |
| LIC-04 | n/a | LIC-04 Clock-rollback guard: not applicable. |
| LIC-05 | n/a | LIC-05 Licence check: not applicable. |

### Offer tool (library)

| ID | Status | Note |
|---|---|---|
| OF-01 | ✅ | Offer register in this browser (`offer-register.js`): every issued version (number, version, date, client, project, status, total) is recorded; projects are kept in IndexedDB with a preview; tabs Offers / Projects / Clie |
| OF-02 | ✅ | There is no server: one function (`offerLines`) with 2-decimal rounding and clamps feeds screen, print, versions and the register. |
| OF-03 | ✅ | Cost per line (furniture = Quote rates, extra lines have their own cost) shown only in the app's "Internal — never printed" block; print and slip never show cost, profit or margin. |
| OF-04 | ✅ | Two different figures with different labels: "Markup on cost" (profit ÷ cost; offer setting "Markup on cost %" applies to the furniture lines) and "Gross margin (profit ÷ net)". `project.js`. |
| OF-05 | ✅ | (unchanged) PRJ-/OF- yearly numbering. |
| OF-06 | ✅ | Versions = immutable snapshots (≤ 30, oldest drop out): "Issue version", quick offer; table with Print (prints the snapshot), Compare (line-by-line + totals vs now), Restore (terms and extra lines). The current state is  |
| OF-07 | ✅ | Import feed: axis mapping presets (W/D/H as named, W/H/D, SketchUp X = depth / Y = width, H/W/D) + size unit (mm, cm, m, inch). `offer-import.js`. |
| OF-08 | ✅ | Feed from outside the model: paste or file — CSV/TSV (delimiter detected, quoted cells), or JSON `{items:[{name, path, code, qty, price, size:[x,y,z] \/ bbox}]}`; columns mapped (header guessed in en/sq/de); rows become  |
| OF-09 | ✅ | Catalogue match with a confidence score (exact code 100/95 %, sizes + name words, a bare code fragment capped at 55 %); ≥ 85 % pre-ticked, the rest need a manual tick; match changeable per row (top 3 or "free line"). |
| OF-10 | ✅ | Net after discount row added to screen and print. |
| OF-11 | ✅ | OF-11 The PROFIN Quote tab already prices board m² by group, edge banding metres, hardware and labour %. |
| OF-12 | ✅ | One ledger function (`offer-tools.js ledger`): offer total charged, advance + payments credited, refunds debited, oldest first — used by the Offer tab, the print and the payment slip. |
| OF-13 | ✅ | One print template, labels in English / Albanian / German (incl. the model-derived line names and units) × 3 themes (navy, graphite, forest green). PDF via the browser print. |
| OF-14 | ✅ | Currency on every amount (advance, balance, ledger, slip); the logo is stored as image data in the browser, no file paths. |

### Project & Offer

| ID | Status | Note |
|---|---|---|
| OFR-01 | ✅ | Browser store: projects (IndexedDB, full file + preview), offers (register), clients (from the register), payments (in the project), company settings; backup/restore file. Products are the PROFIN catalogue + extra lines. |
| OFR-02 | ✅ | Payment slips numbered FP-yyyy-nnnn (yearly max + 1) when the payment is saved. |
| OFR-03 | ✅ | OFR-03 Line discount, global discount, VAT, advance, balance with the same rounding and clamps. |
| OFR-04 | ✅ | OFR-04 Printed global discount amount, thousands separators, currency on every amount. |
| OFR-05 | ✅ | Account statement (ledger) on screen and on the offer print; A5 payment slip print (received from, amount, type, offer total, paid so far, balance). |
| OFR-06 | ✅ | Projects list with preview image in the Offer register; "Open project" loads the kept project. |
| OFR-07 | ✅ | OFR-07 Offer lines from the model: furniture (quote rates), floor m², laying, skirting m, wall decor m², worktop cut-outs and joints, plus extra lines. |
| OFR-08 | n/a | OFR-08 Not applicable (no separate database records to cascade). |

### Custom parts

| ID | Status | Note |
|---|---|---|
| PRT-01 | ✅ | Extra parts now work on every built-in unit too (cabinet.js + "Extra parts" section in cabinet-tools.js): presets shelf, centre divider, left/right side, back, blind filler 100, free panel; x/z/dx/dy/dz. |
| PRT-02 | ✅ | Extra parts take the material and edging of their role; codes XP-001… |
| PRT-03 | ✅ | PRT-03: additive: rows are appended to the unit's cut list. |
| PRT-04 | ✅ | Tools › Library folder… (`library-tools.js`): with the File System Access API choose a folder (remembered in IndexedDB), read every `.json` in it (one `PROFIN_UNIT` per file, or library bundles), add items to My library, |
| PRT-05 | n/a | PRT-05 / n/a / Overlay precedence only existed because several editors wrote rows over one template; PROFIN has one parametric source per unit. |
| PRT-06 | n/a | PRT-06 / n/a / Every editor apply is one undo step (`model.op`); shared definitions are kept on purpose (edit one = all copies, like components) and the inspector offers Make unique; the `{ok, message, …}` reply was the  |

### Radius panels

| ID | Status | Note |
|---|---|---|
| RAD-01 | ✅ | RAD-01 Rounded-corner panel type: any/all corners, max r = min(w,h)/2, up to 48 segments per 90°. |
| RAD-02 | ✅ | RAD-02 Radius end units (base/wall/tall): curved front = straight + πr/2, top/bottom/shelves/kick follow the curve; developed length + radius in the cut list. |
| RAD-03 | ✅ | RAD-03 Side stops 4 mm after the end of the curve. |
| RAD-04 | ✅ | Radius end unit top "Two rails (front rail bent)": front rail bends concentric with the corner (R / R − rail depth, quarter disc + note when deeper than the radius), rear rail straight, developed length in the cut list.  |
| RAD-05 | ✅ | Part packages "Parts that follow the radius": bent side only / + top/bottom / + shelves (bent-side variant), front + top/bottom + shelves / front + top/bottom / curved front only (curved variant); parts outside the packa |
| RAD-06 | ✅ | `arc-detect.js`: select ≥ 3 standing boards → "Boards → curved board" when their centres fit one circle (least squares, max(3 mm, 1.5 % R)) and they are tangent (±12°), same thickness / height / level; becomes a parametr |
| RAD-07 | ✅ | RAD-07 Left versions by mirroring (no self-crossing); the gap is a fixed 4 mm, no misleading field. |
| RAD-08 | ✅ | Radius sheet per radius unit (end unit, bent side, quarter shelf, curved end panel, rounded panel): 01 plan with R leader, 02 front, 03 side, 04 radius detail (outer/inner arc, segments, chord, 4 mm gap after the curve), |

### Room builder

| ID | Status | Note |
|---|---|---|
| RB-01 | ✅ | RB-01 Lengths are stored in mm. |
| RB-02 | ✅ | RB-02 Corner joins: PROFIN `buildRoom` extends joined walls by their thickness (existing). |
| RB-03 | ✅ | RB-03 Template walls follow the room face with the thickness outside (`room-templates.js`). At inside (reflex) corners the next wall starts 2 mm along, so the corner join no longer pokes into the room. |
| RB-04 | ✅ | RB-04 "Wall by wall" uses absolute headings (0° = +X), closes the outline itself and fixes the winding by signed area. |
| RB-05 | ✅ | RB-05 Walls run z 0..H; floor and ceiling slabs come from the room (existing). |
| RB-06 | ✅ | RB-06 Floor placement is the same everywhere (one slab, existing). |
| RB-07 | ✅ | Ceiling follows the closed room outline too (`ROOM_HOOKS.ceiling` in `room.js`, used by `floors.js`); L/U rooms no longer get rectangular slabs. |
| RB-08 | ✅ | RB-08 Openings are parametric records `{wall, at, w, h, sill}` and survive wall edits. A template replaces the walls and warns that their openings go too. |
| RB-09 | ✅ | RB-09 Walls are room data, not nested instances (existing). |
| RB-10 | ✅ | `openings.js` + opening inspector: distance measured from the left end, the right end or the wall centre — left/right as seen from inside the room (wall start = viewer's left) — to the opening's near edge or its centre;  |
| RB-11 | ✅ | RB-11 Opening types with default sills: door 0, window 1000 (existing `OPENING_TYPES`). |
| RB-12 | ✅ | RB-12 Walls are edited individually and keep their shape; template settings are remembered. |
| RB-13 | ✅ | RB-13 Walls are typed room data, and all strings are in English (with Albanian translations). |
| RB-14 | ✅ | RB-14 All inputs are mm numbers. |

### Component editor / structure

| ID | Status | Note |
|---|---|---|
| RK-01 | ✅ | RK-01 Groups are edited through definition references. The data is re-read after every op, so there are no stale index paths. |
| RK-02 | ✅ | RK-02 Everything is in mm, with X = width, Y = depth, Z = height. No axis swap. |
| RK-03 | ✅ | RK-03 Real WebGL viewport with a z-buffer (existing). |
| RK-04 | ✅ | RK-04 The Move/Rotate/Push-Pull tools give live feedback (existing). |
| RK-05 | ✅ | RK-05 Smart resize (`structure-editor.js`): |
| RK-06 | ✅ | RK-06 A shared group is made unique first, and shared child definitions are cloned before resizing (verified). |
| RK-07 | ✅ | `structure-editor.js`: role order manual → kind (cabinet / worktop / group / opening) → name rules (English, German, Albanian words; editable in Tools › Part role rules…, kept in the browser). Group inspector "Part roles |
| RK-08 | ✅ | RK-08 Cabinets inside a group get new spec w/d/h and rebuild parametrically; they are never scaled. |
| RK-09 | ✅ | Smart resize verifies the result (group must measure the asked size ±0.8 mm when there are no warnings); otherwise the op throws and is rolled back. |
| RK-10 | ✅ | RK-10 Inspector follows the selection live (existing). |
| RK-11 | n/a | RK-11 Dead functions: not applicable. |
| RK-12 | ✅ | RK-12 One undo step per action ("Resize group", each quick edit). |
| RK-13 | ✅ | RK-13 The cut list is always computed from the definitions, so nothing has to be synced. |

### Sink module

| ID | Status | Note |
|---|---|---|
| SNK-01 | ✅ | SNK-01 Decision: procedural sink/hob families stay; the auto cut-out is ported (`modules/worktop-pro.js`). |
| SNK-02 | ✅ | Sink library (`sinks.js`, Tools › Sink library): 19 parametric sinks in 4 categories (stainless inset, granite composite, ceramic, undermount) with SVG top-view thumbnails, search and category chips. Folder scan / thumbn |
| SNK-03 | ✅ | Sink inspector: model, width / depth with "Keep the ratio", scale % of the model size, reset, finish (8), cut-out inset from the rim. Origin = middle of the front edge, so resizing stays centred; the Worktop PRO cut-out  |
| SNK-04 | ✅ | `sinks.js sinkCutouts` + `worktop-pro.js` auto cut: priority 1 = the outline the sink model provides (inset: the outline under its rim, per material's rim width and radius, round sinks a circle; undermount: each bowl's o |
| SNK-05 | ✅ | A placed sink / hob turns to face the nearest base-unit front (≤ 1800 mm, horizontal distance + 0.2·Δz) about its own centre; R during placement overrides. |
| SNK-06 | ✅ | SNK-06 Real through-hole in the worktop (boxes around it), updated automatically when sinks/hobs move, listed in the cut list and report. |

### Under-stairs

| ID | Status | Note |
|---|---|---|
| STR-01 | ✅ | STR-01: the slope comes from end heights + high side, or from two stair points minus a clearance. Heights are taken at x=0 and x=W in local mm. |
| STR-02 | ✅ | "Under a stair line" (multi-selection and unit inspector, stair-run.js): one continuous line (low / high end height over the whole run, high side, clearance) through the envelope of the selected units in the first unit's |
| STR-03 | ✅ | STR-03: doors and back are clipped with Sutherland–Hodgman; parts under 1 mm² are dropped; shapes are TRIANGLE / TRAPEZOID / RECT / POLYGON. |
| STR-04 | ✅ | STR-04: the sloped top strip has its underside at `t·√(1+a²)` and vertical ends; its cut length is the sloped face. |
| STR-05 | ✅ | STR-05: sides and dividers are bevelled along the underside. Shelves stay below each compartment's lowest point. Step mode has step tops and risers. |
| STR-06 | ✅ | Non-destructive: the original unit stays in the spec; "Back to the original unit" restores it and remembers the line, "Cut again under the same line" re-applies it. |
| STR-07 | ✅ | Angle-cut sheet for every unit with angled / polygon parts (under-stairs etc.): true outline, length of every edge (sloped edges orange), angle from horizontal and from square, production note; in shop drawings and the p |
| STR-08 | ✅ | STR-08: not needed. The build outputs only the clipped parts. |

### Suite launcher

| ID | Status | Note |
|---|---|---|
| SUITE-01 | ✅ | All tools launcher shows per-module load status (✓ loaded / ✗ not loaded with the error, tools per module) from `REGISTRY.moduleStatus` (set in `modules/index.js`, which also tags each menu entry with its module); Tools  |
| SUITE-02 | ✅ | Launcher "By module" view (default, remembered) in the classic order with PROFIN names: Cabinets, Floor Studio, Wall decor, Worktops, Arrange & align, Sinks, Walls & openings, Wall layout, Project & offer, More furniture |
| SUITE-03 | ✅ *verified* | Feature modules load one by one with try/catch; a failing module is skipped and reported, start-up callbacks are isolated — js/modules/index.js, main.js (lead, round 2). |
| SUITE-04 | ✅ | Tools › Icon theme: line, bold, filled, colour, duotone toolbar icons with live previews; labels on/off; remembered in the browser. |
| SUITE-05 | ✅ | Global activity bar `app.busy()` (12 % → creeping to 56 % → 100 %, hides after 1.15 s, red on error, parallel tasks counted). Used for render shader compile, GLB export, sheet re-optimising, legacy import. |
| SUITE-06 | n/a | SUITE-06 No licensing in PROFIN. |
| SUITE-07 | ✅ | SUITE-07 One app shell hosts every module (registry + Tools menu), no per-module toolbars. |

### Cabinet dialogs

| ID | Status | Note |
|---|---|---|
| UI-01 | ✅ | UI-01 Two-level inspector: PROFIN already had it (unit inspector, plus part inspector in Edit-parts mode). Selection sync is synchronous, so no debounce is needed. |
| UI-02 | ✅ | UI-02 Every edit is one `model.op` with a single rebuild. Quick-edit buttons apply to all selected units in one undo step. |
| UI-03 | ✅ | UI-03 Parts are addressed by a stable `code` (`spec.overrides[code]`, already in PROFIN). "— as the unit —" removes an override; Quick edit → "↺ Part colours" clears them all. |
| UI-04 | ✅ | Same virtual list for the catalogue (1840 items smooth) and the outliner; tokenised search over name, code, category, size kept. |
| UI-05 | ✅ | UI-05 Plinth/legs come from data per catalogue item. PROFIN `TYPES[type].floor` sets the default plinth. |
| UI-06 | ✅ | Live handleless re-layout in 3D: notch zones in the sides, visible gaps around mid channels, vertical channel side/mirroring. |
| UI-07 | ✅ | UI-07 Interactive placement already existed (click to place, Alt+click to place several). Auto-linear placement = "Copy ⇥" with a gap, plus "Line up side by side". |
| UI-08 | ✅ | UI-08 Quick edit has board presets 16/18/19/22, and the Construction field takes a custom thickness. The outer size stays fixed. |
| UI-09 | ✅ | Handle rotation snaps 0/90/180/270, offset label "Offset from the edge", length empty/0 = model length. |
| UI-10 | ✅ | Mapping controls: ↔ horizontal / ↕ vertical / along the longer side, real size or stretch to the face, scale 25–300 % with 50/75/100/150/200 % presets (dialog) and per unit in the inspector section "Material roles & text |
| UI-11 | ✅ | Role vocabulary carcass / fronts / backs / kickboards / drawer boxes / glass / worktops (+ the wardrobe roles); the visual decor (board code) stays separate from the production class and thickness (`productionClass`), sh |
| UI-12 | ✅ | Nesting group names use the production material: REAL mode swaps material / thickness from `room.production`, and the machine alias (`material\/decor\/T.TT`) gives the group's name (decor shown beside it). The same alias |
| UI-13 | ✅ | Per-side edging with keep semantics and draft-then-apply (one rebuild) — see CAB-051. |
| UI-14 | ✅ | UI-14 The auto-edge rule was already in PROFIN `cutList()`: fronts on 4 sides, carcass on the front edge, backs none. |
| UI-15 | ✅ | UI-15 `nesting.js` ports: |
| UI-16 | ✅ | UI-16 Panels are grouped by material code + thickness (in PROFIN the code is the physical finish). Gola/profile roles are excluded, and worktops can be left out. |
| UI-17 | ✅ | Sheet size order: machine sheet (the machine material list record the alias points at) → saved profile (material + T → material → board type + T → board type) → custom size for all → the material's own sheet → 2800 × 207 |
| UI-18 | ✅ | UI-18 With "Respect the grain" on, grained boards (and parts with explicit grain) are not rotated; `grain:'locked'` always blocks rotation and grain "width" is pre-turned. Kerf is added to every placement, with a trim pe |
| UI-19 | ✅ | Sheet layout tab → "✋ Edit by hand" per sheet (`nest-manual.js`): drag with smart snap (trim lines, neighbour edges, kerf-offset edges; two-axis snaps preferred), collision check with kerf, drop springs back when invalid |
| UI-20 | ✅ | Quick offer: one click on the Quote tab (or Offer tab / Tools) — numbers, today's date + validity, VAT, status Sent, a version, register entry and print. Same engine as the full offer (transport and installation are offe |
| UI-21 | ✅ | Drawer stacks ≤ 12 rows, single AUTO row, overflow refused; handleless gaps top/mid/normal/bottom. |
| UI-22 | ✅ | Column editor (column-editor.js "Column (tall unit)"): total height locked; fridge bottom + middle fixed, AUTO top ≥ 80; oven/microwave lower section, niches, AUTO top ≥ 100; "Lock heights, top = AUTO". |
| UI-23 | ✅ | Back modes surface / groove (inner + 2 × depth, depth ≤ t − 2); gap validation 0–30 mm, fronts ≥ 60 mm wide (note), measured gaps shown live. |
| UI-24 | ✅ | `nestingExport()` is the layout contract (placements, stock, totals, optimisation, trim, kerf, settings; `lastNestingExport()`). Nesting CSV / DXF, requirements and the nesting report all take it as input. There is no se |
| UI-25 | ✅ | UI-25 PROFIN already had many shortcuts. New: "/" focuses the library search. |

### Wardrobe designer

| ID | Status | Note |
|---|---|---|
| WAR-01 | ✅ | Zones of kind "Split into sections" divide again into their own sections (any depth up to 4): dividers only inside that zone, own zone stacks, fixed shelves, contents, drawers, notes and codes (`DIV-1-2.1`, `FS-1-2.1-1`… |
| WAR-02 | ✅ | Free divider handling: "Add divider" in any zone (a one-zone section splits into two sections, any other zone becomes a split zone), "Remove divider" merges the two neighbours (left contents stay, fixed widths add up inc |
| WAR-03 | ✅ | Typed / CSV sizes must add up to the space minus the boards between ±1.5 mm, each ≥ 150 (sections) / ≥ 100 (zones), else refused with a message: "Section widths" and "Zone heights" CSV fields in the inspector, "Split int |
| WAR-04 | ✅ | WAR-04: fixed shelves between zones are generated automatically and disappear when a zone is removed. Other contents re-flow. |
| WAR-05 | ✅ | 2D wardrobe editor (inspector "Wardrobe editor (2D)" + "Open large editor…" dialog, wardrobe-editor.js): drag dividers sideways and fixed / loose shelves up and down (1 mm, Shift = 32 mm), neighbours take the difference, |
| WAR-06 | ✅ | WAR-06: front set-back / back clearance / side clearance clamps; 2 mm drawer-front reveals; box from runner 12.5 / inset / back clearance; `bh=max(min(sideH,fh-24),50)`; runner length picked from standard sizes. |
| WAR-07 | ✅ | WAR-07: the `hs` height list is used only if the count matches and it fits; otherwise `max((h-gap(n-1))/n,60)`. `hs` has no inspector field. |
| WAR-08 | ✅ | WAR-08: drawer-box joinery fixed. Sides are full depth; the base sits between the sides; front and back stand on the base. No overlaps. |
| WAR-09 | ✅ | WAR-09: sides full height; bottom and top between the sides; back fitted t..H-t; clamps W 400–6000, H 700–4000, D 300–1200, t 8–40. |
| WAR-10 | ✅ | WAR-10: "evenly spread" mode `dw=(W-2side-gap(n-1))/n` with alternating hinges, and a single door stays single. Also a per-section mode (auto 1/2 doors, hinge side per section). |
| WAR-11 | ✅ | WAR-11: 2–4 sliding panels on two lanes with an overlap setting, top and bottom tracks, and a new `slide` mover (viewer supports it). Flush pulls; rollers and tracks go to the BOM. |
| WAR-12 | ✅ | WAR-12: glass doors with 50×22 aluminium stiles/rails (role GlassFrame, metres in the BOM) and a 4 mm pane at mid-depth. Codes are interpolated; the size message gives the real minimum. |
| WAR-13 | ✅ | Round feet with own Ø (25–100), inset (≥ Ø) and 4 / 6 / 8 pattern (front/back and side middles), error note when they do not fit; plinth choice recessed kickboard / plinth front flush with the doors (in the door plane, a |
| WAR-14 | ✅ | Filler modes outside / inside flush with the fronts / inside flush with the carcass front, plus filler set-back (Y offset) and filler depth (board strip or a deep panel). |
| WAR-15 | ✅ | Full role list (`MAT_ROLES`): carcass, left/right side, bottom, top, back, shelves, dividers, fillers, drawer sides, drawer backs, drawer bottoms, drawer boxes, inner drawer fronts, doors, kickboard, plinth front, glass, |
| WAR-16 | n/a | WAR-16: not needed. PROFIN units are parametric specs, so there is no scan of foreign geometry. |
| WAR-17 | ✅ | Editable dimension chains in the 2D editor: overall width / height (all fixed sizes scale with it, fully fixed lists re-fit exactly), section clear widths (blue), zone clear heights (green), shelf clear gaps (orange, mov |
| WAR-18 | ✅ | Dual view (facade with leaf widths, swing marks and heights │ interior with zones) on one sheet; second sheet with side section, zone table (zone · kind · contents · X · Z · clear W/H · depth) and element table; in the d |
| WAR-19 | ✅ | Wardrobe drafts (`wardrobe.js`): save / load / delete named drafts in the browser, export / import `.wardrobe.json` (`PROFIN_WARDROBE_DRAFT` v1) with the limits ≤ 5 MB, ≤ 3000 elements, ≤ 200 zones and size checks. |
| WAR-20 | ✅ | WAR-20: every board goes to the cut list and every fitting to the BOM; the build is the only source. |

### Wall Layout

| ID | Status | Note |
|---|---|---|
| WL-01 | ✅ | WL-01 Frame from the wall's own a→b direction (diagonal walls correct). |
| WL-02 | ✅ | WL-02 Items in front of the wall within the scan depth (openings excluded), clipped to the wall, sorted by position. |
| WL-03 | ✅ | WL-03 Gap sweep with the band rule, used/free, warning under the smallest filler, overlaps with a depth check, clearances. |
| WL-04 | ✅ | WL-04 Align left/centre/right/floor/ceiling/after the last with snap gap; distribute flush to both ends. |
| WL-05 | ✅ | WL-05 Filler suggestions from the 14 standard widths (single ±1, pair ±10, max 3) + one-click filler panel for small gaps. |
| WL-06 | ✅ | Wall layout › "Live dimensions in the 3D view" (and Tools › Live wall dimensions): a dimension chain over the viewport — items blue, free gaps green / amber below the smallest filler, overlaps red, the wall length — draw |

### Worktop

| ID | Status | Note |
|---|---|---|
| WT-01 | ✅ | Board types compact 12 / quartz 20 / granite 30 / wood 40 / custom 38 in the Worktop PRO dialog and the worktop inspector (sets thickness, and the matching PROFIN material); clamps depth 50–2000, thickness 2–150, edge ra |
| WT-02 | ✅ | Two-point worktop: draw the slab with the Board tool (two corners + thickness) → "Make it a worktop" (inspector / command `board-to-worktop`) gives a real worktop with cut-outs, edges, upstands. |
| WT-03 | ✅ | Tools › Free worktop slab (4 points) / Worktop PRO › "Free slab": click 3–4 corners on the units or the floor; a real worktop with an outline (first edge = local x), extruded upward with the board thickness, cut-outs as  |
| WT-04 | ✅ | WT-04 Unit-driven runs, overhangs, L/U corners with mitre (seam drawn) or butt joints, sink/hob cut-outs, back notches, edge profiles, upstands, splashbacks, report. |
