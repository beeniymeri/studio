# 04 — Wardrobe, Corner, Under-Stairs, Door/Front & Custom-Part Editors

Reverse-engineered specification of the AJ ("ARMENDI CABINET STUDIO PRO", extension 5.6.116) editor tools that sit on top of the core AJ Cabinet engine. It is written so the tools can be re-implemented in a web app or a Windows app without the SketchUp sources.

All paths below are relative to `aj-archive/source/modules/armendi_cabinet_studio_pro/` unless they start with `source/`. All dimensions are in **mm**. The coordinate convention is the one used everywhere in AJ:

| Axis | Meaning | Origin |
|---|---|---|
| X | width, left → right | outer face of the left side |
| Y | depth, front → back | front plane of the carcass (fronts sit at **negative Y**) |
| Z | height, floor → top | underside of the carcass (feet and plinth go to negative Z) |

`aj.box_vertices_mm(x,y,z,dx,dy,dz)` + `aj.add_poly_box(...)` (core engine) produce an axis-aligned box. Every editor then promotes the box to a **ComponentInstance** and writes part metadata into the `AJ_CABINET_PART` dictionary (see §8).

---

## 0. Tool map and integration

| Tool (menu label) | Ruby module / file | UI file | Version const | Own attribute dict |
|---|---|---|---|---|
| Garderoba — Wardrobe Designer PRO | `WardrobeDesignerPro` / `wardrobe_designer_pro.rb` | embedded heredoc `html` (wardrobe_designer_pro.rb:294-855) | `5.6.90` (dialog title says 5.6.87) | `AJ_WARDROBE_DESIGNER_PRO` |
| Korpuset në KËND — Corner Cabinet Editor PRO | `CornerCabinetEditorPro` / `corner_cabinet_editor_pro.rb` | `aj_cabinet/ui/corner_cabinet_editor_pro.html` | `5.6.113` | `AJ_CORNER_EDITOR_PRO` |
| NËN SHKALLË — AJ Under Stairs Studio PRO | `UnderStairsStudioPro` / `under_stairs_studio_pro.rb` | `aj_cabinet/ui/under_stairs_studio_pro.html` | `1.0.4` | `AJ_UNDER_STAIRS_PRO` |
| Dyert — Door Editor PRO Industrial | `DoorEditorPro` / `door_editor_pro.rb` | `aj_cabinet/ui/door_editor_pro.html` | `5.6.75` | `AJ_DOOR_EDITOR_PRO` |
| Front Editor / Generator PRO | `aj_cabinet/main.rb:11171-11330` (core) | `aj_cabinet/ui/front_editor.html` | `5.6.40` | part overrides (core) |
| Custom Part Editor PRO | `CustomCabinetPartEditorPro` / `custom_cabinet_part_editor_pro.rb` | `aj_cabinet/ui/custom_cabinet_part_editor_pro.html` | `5.6.100` | `AJ_CUSTOM_CABINET_PART_EDITOR_PRO` |
| Personal component library | `UserComponentLibrary` / `user_component_library.rb` | (buttons in Corner/Door editors) | `5.6.75` | — |

**Launcher** (`main.rb`): it `require_relative`s all modules (main.rb:17-22). The menu items are at main.rb:1246-1249, the open handlers at main.rb:869-911, and the toolbar buttons at main.rb:1295+ ("GARDEROBA PRO", "Door Editor", "Nën Shkallë"). Every open handler first calls `license_manager.ensure_active!`. Door and Corner require a selected cabinet. Under-Stairs requires at least one selected ComponentInstance. Wardrobe opens even without a selection ("create from zero").

**Production overlay chain** (`aj_cabinet/main.rb:12659 dynamic_parts_for`) decides which rows Cut List, BOM, Nesting and machine export see for a cabinet. The precedence order is:

1. Under-Stairs enabled → re-enter with the overlay disabled (`with_disabled`), then `UnderStairsStudioPro.merge_rows` (it removes changed or removed codes and appends the polygon parts).
2. Custom Part enabled → base rows + custom rows (additive).
3. Wardrobe live rows (`wardrobe_authoritative_parts_for`): if any exist they are the **complete** BOM.
4. Door Editor enabled → base rows minus replaced `Front` codes, plus generated rows.
5. Corner Editor + `under_stairs` flag → generated rows only (native geometry, no template).
6. Corner Editor enabled → base template rows + generated rows + an optional hardware row.

Port rule: implement each editor as an **overlay** with an `enabled` flag, a `with_disabled` re-entry, and a `merge_rows(base)` function.

---

## 1. Garderoba PRO — Wardrobe Designer

### 1.1 Purpose
It is a 2D CAD editor for wardrobe interiors (dividers → zones → shelves, rods, drawers, doors, fillers, feet). It also has a "create from zero" wizard that builds the carcass, doors, plinth, feet and fillers. All editing happens in SVG; SketchUp geometry is written only on **APLIKO** (UI note: "Performance Engine: preview punon vetëm në SVG… gjeometria shkruhet vetëm një herë te APLIKO"). Every generated panel is a real ComponentInstance, so Cut List and Nesting pick it up.

### 1.2 Constants (wardrobe_designer_pro.rb:9-32)
`DEFAULTS`: width 1800, height 2400, depth 600, panel 18, back 8, front_setback 20, back_clearance 8, side_clearance 1, snap 32.

`PRESETS` IND-01…IND-14. Divider X values are absolute for a 1800-wide interior and are scaled by `env.width/1800` on load. `shelves:[[zoneIdx,count]]`, `drawers:[[zoneIdx,count]]`, `rods:[zoneIdx]`. Examples:
- IND-01 "2 zona — rafte + varëse": dividers [900]; shelves [[0,5],[1,1]]; rods [1].
- IND-03 "3 zona — sirtarë qendër": dividers [600,1200]; shelves [[0,5],[1,2],[2,4]]; drawers [[1,4]]; rods [2].
- IND-14 "Premium 5 zona": dividers [360,720,1080,1440]; drawers [[2,4]]; rods [1,3].

Preset load (`loadPreset`, :849):
- dividers are full height, `x=clamp(x*scale,0,W-t)`.
- `ensureZones()` runs next.
- shelves go at `z=snap(b.z+i*b.h/(n+1))` (movable).
- a drawer block uses h `min(760,b.h*0.45)` and depth `max(250,D-45)`.
- a rod uses x `b.x+35`, z `snap(b.z+min(1650,b.h-100))`, w `max(60,b.w-70)`, Ø25, rod_y 280.

### 1.3 Reading an existing wardrobe (scan)
- `wardrobe_definition?` (:62): the name, code or category matches `/(garder|dollap|wardrobe|closet|armoire|schrank)/`, or the definition has `GEN_DICT.wardrobe_editor_enabled`.
- `collect_part_records` (:134): walks groups and instances recursively. An entity is a part if it has a role, has direct faces, or has no nested children. Untagged containers are traversed.
- `entity_role` (:108): if no role is set, it falls back to name regexes (Albanian/English): `ndarj|divider` → Divider, `raft|shelf` → Shelf, `sirtar|drawer` → Drawer, `shuf|rail|hanger` → HardwareRail, `anesore.*maj` → SideLeft, `fund|bottom`, `tavan|top`, `shpin|back`, `der|front`.
- `infer_envelope` (:168): finds the interior box.
  - Sides are candidates with `dx≤55`, `dz≥0.55·H`, `dy≥0.35·D`.
  - Horizontals have `dz≤55`, `dx≥0.45·W`, `dy≥0.30·D`.
  - The back has `dy≤30`, `dx≥0.45W`, `dz≥0.45H`.
  - Panel thickness `t` = median of the side/top/bottom thicknesses, forced to 18 if outside 5–60.
  - Envelope = `{left=left.max_x, right=right.min_x, bottom=bottom.max_z, top=top.min_z, front=max(side.min_y), back=min(side.max_y, back.min_y)}`, with width/height/depth each ≥100.
- `classify_record` (:210): roles map directly. The geometric fallback applies only for items more than 30 mm inside the envelope.
  - divider: `dx ≤ max(45,2.2t)`, `dz > 0.28H`, `dy > 0.30D`.
  - shelf: `dz ≤ max(45,2.2t)`, `dx > 120`, `dy > 0.28D`.
  - Anything else is a dashed "reference" shown in CAD.
- `scan_wardrobe` (:230): if `GEN_DICT.last_layout_json` exists, the saved elements and zones are returned (source `saved`). Otherwise existing dividers and shelves become editable elements (source `existing`) and are deduplicated with tolerance x/z <2, w/h <3 (`dedupe_elements` :270).

### 1.4 Element model (JS `state.elements`, sent to Ruby; normalised in `normalize_elements` :1096)
Coordinates are relative to the **interior envelope** origin (env.left, env.bottom). There are at most 240 elements.

| Field | Range / default (Ruby clamp) |
|---|---|
| type | `divider shelf drawer rod door filler_left filler_right filler_top foot` |
| x,z | interior: [0, W-1]/[0, H-1]; fillers: ±100000 |
| w,h | ≥1, ≤ remaining interior (fillers ≤100000) |
| depth | [25, 100000] |
| t | [6, 80]; fillers ≥18 |
| count | [1, 12] |
| shelf_kind | `fixed` / `movable` (movable → role ShelfMovable, `hole_pitch_mm=32`) |
| drawer_mode | `full_box` (default) / `fronts_only` / `side_panels` |
| drawer_box_depth | default = depth; [120, env.depth] |
| drawer_side_h | 120; [50, 500] |
| drawer_side_t / back_t / bottom_t | 16 / 16 / 8; [6,30] / [3,30] / [3,25] |
| drawer_runner | [0, 50] (UI default 12.5) |
| drawer_left_panel_w / right_panel_w | [0, 0.45·W] (fixed thickness 18) |
| drawer_panel_t / d / h | 36 / 450 / 600; [6,60] / [100,D] / [80,H] |
| drawer_gap | [0, 20] (UI 3) |
| drawer_heights | CSV list, each >20, used only if count matches |
| drawer_front_inset | [0, D-30] (UI 25 placed / 50 zone tool) |
| drawer_box_inset | default 45; [0, D-120] |
| door_inset | [0, D-20]; door_opening `left/right/fixed` |
| rod_y (front offset) | 280; [20, D-20]; rod_diameter default t; [10, 80] |
| zone_id, zone_boundary, parent_zone_id, locked, source | bookkeeping |

### 1.5 Zone hierarchy (JS, :633-779)
A zone is `{id:'Z###', parent_id, x, z, w, h, level, name, active, split_axis:'v'|'h'|null}`. Only **active** zones are "bays". They are sorted by x asc, then z desc (`bays()` :635).

- **Initial zones** (`ensureZones` :633): full-height dividers (`z≤5`, `h≥H-10`) cut the interior. Cut points are `[0, divider.x…, W]`. Zone i spans `l=cuts[i]+(i?t:0)` to `r=cuts[i+1]`, with w ≥50.
- **Wizard zones**: `step=iw/count`. Divider i has `x=i*step-t/2`, and zones are built from the same cut list.
- **Hit test** (`bayForPoint` :638): the smallest-area zone containing the point (±2 mm). Otherwise the nearest centre.
- **Split by divider** (`splitBayAtDivider` :728): the zone must not already have active children. The divider must span the full zone height (±2 mm), otherwise it stays a free panel. `cut=clamp(x, b.x+80, b.x+b.w-t-80)`. Left = [b.x, cut], right = [cut+t, b.x+b.w]. Both must be ≥80. The parent becomes inactive with `split_axis='v'`. Children are named "1"/"2" at level+1. Existing elements are re-owned by their centre.
- **Split by shelf** (`splitBayAtShelf` :746): the shelf must span the full width. `cut=clamp(z, b.z+60, b.z+b.h-t-60)`. Lower/upper must be ≥60. `split_axis='h'`.
- **prepareDividerZoneSplits** (:830): runs before every Apply/Create. Every unlocked divider or shelf with source `mouse_placed`/`new` is converted into a split once (dividers first). Its source then becomes `zone_split_applied`.
- **N-way split** (`splitActiveBay` :764):
  - Inputs: axis v/h, count 2–10, mode `equal` / `custom` CSV, min W 220 / min H 180 (clamped 80–1000).
  - `avail = (w or h) - (n-1)*t`. Custom sizes must sum to `avail` ±1.5.
  - Children are laid out with a t gap.
  - `rebuildBoundaryForParent` (:725) then inserts **locked boundary elements**. For v these are dividers `{x=child.x+child.w, z=p.z, w=t, h=p.h}`; for h they are fixed shelves. They are marked `zone_boundary:true, parent_zone_id`.
- **Merge** (`mergeParentZones` :765): deletes all descendants and their boundary elements. With "keep contents" (default on) it re-owns the contents to the parent. `mergeZoneWithSibling(dir)` merges two leaf siblings into one bbox zone named "a+b".
- **Zone dimension edit** (`updateBayDimensions` :726): x/z/w/h are clamped inside the parent with minW/minH. Contained elements are scaled proportionally; shelves and drawers re-snap to full width. Boundaries are rebuilt.
- **Divider drag** (`moveDividerAndZones` :669): finds the left zone (right edge ≈ old x) and the right zone (left edge ≈ x+t), with tolerance `max(3,t+2)`. It resizes both, keeping each ≥80, and rescales their elements (`syncZoneElements`: shelves take the full zone width; others keep their relative x).
- **Zone path label**: `"Zona 1.2"` = names along the parent chain.

### 1.6 Zone tools (right panel "Zona aktive — INDUSTRIAL")
| Tool | Inputs (default) | Algorithm |
|---|---|---|
| Rafte për ZONËN | count 5 (0–24), kind movable/fixed, first-from-top 250, last-from-bottom 220, pitch 320 (≥32), mode equal/pitch, t 18 (6–50), depth 0=auto, checkbox "make sub-zones" | `zTop=b.z+b.h-top-t`, `zBottom=b.z+bottom`. equal: `z_i=zTop-i*(zTop-zBottom)/(n-1)` (n=1 → zTop). pitch: `zTop-i*pitch`, stop below b.z. Snap. Optional `zonesFromShelves` turns each gap ≥60 into a child zone and locks the shelves as boundaries. (:770) |
| Sirtarë | count 4 (1–12, quick-pick 3–7), start-from-bottom 0, block height 720, type, side-panel t 36 / d 450 / h 600, extra L/R panels 0 (thickness 18), box depth 0=auto (`max(250,D-45)`), side h 120, side/back/bottom t 16/16/8, front material, runner 12.5, gap 3, front inset 50, box inset 50, heights CSV | Replaces the zone's drawers. `x=b.x+left(+pt if side_panels)`, `w=max(80,b.w-left-right(-2pt))`, `z=b.z+bottom`. (:771) |
| Dyer | count 2 (1–12), gap 2, top 0, bottom 0, t 18 (8–40), inset 0 | `ww=(b.w-gap*(n+1))/n`, `x_i=b.x+gap+i*(ww+gap)`, `z=b.z+bottom`, `h=b.h-top-bottom`. Opening alternates left/right. Sets manageDoors=true. (:775) |
| Varëse / shufra | 1 or 2 rods, rod1-from-top 350, rod2 1200, left 35, right 35, manual length 0=auto, front offset 280, Ø25 | `len=manual?min(manual,avail):avail`, with `avail=max(60,b.w-l-r)`. `z=clamp(snap(b.z+b.h-top), b.z+20, b.z+b.h-20)`. (:776) |
| Raft fiks sipër varëses | from-top 250, t 18 | fixed shelf at `snap(b.z+b.h-top-t)`. (:777) |
| Module të gatshme | `shelves` (5 shelves), `long_hang` (rod 350 + top shelf), `double_hang` (rods 350/1200 + top shelf), `drawers_hang` (4 drawers H720 + rod 950 + top shelf), `drawers_shelves` (4 drawers + 4 shelves top250/bottom100), `linen` (8 shelves 180/180) | `applyZonePreset` :779 |
| Kopjo / Ngjit / Pastro zonën | — | copies non-divider elements relative to the zone origin. Paste clips them to the target zone. Clear keeps locked items, boundaries and dividers. |

Quick add (toolbar):
- "Seri raftesh" count 5: `z=b.z+i*b.h/(n+1)`.
- "Sirtarë" count 4: block `min(760,0.45h)` at the zone bottom.
- "Dyer në zonë" count 2, gap 2: `w=(b.w-gap*(n+1))/n`.

Mouse placement mode (`placementClick` :785) with cards: Raft, Seri raftesh, Sirtarë, Shufër, Ndarje V, Llajsne M/D/Lart, Këmbë.
- Series inputs: count 5, distance from bottom 100, from top 100, gap 250, "auto proportional" (default on). Auto: `z=b.z+bottom+(i+1)*(b.h-bottom-top-t)/(n+1)`. Manual: `z=b.z+bottom+i*(gap+t)`.
- A divider is placed at full zone height, centred on the cursor.
- A filler is placed outside the zone edge, thickness max(18, field `et`).
- A foot is 50×50×50 at z=0.

Drag (`dragMove`):
- Shelves move freely in Z with 1 mm resolution. SHIFT snaps to the snap step (1/5/10/32/50, default 32).
- Dividers always snap.
- Arrow buttons nudge by one snap step.
- A click without drag opens the **Quick Editor** modal (`openQuickEditor` :676). It holds the type-specific fields, plus divider split mode `position` / `equal` / `custom` (left/right widths that must sum to `b.w-t` ±1.5, each ≥80).

### 1.7 Industrial rules (left panel)
- Snap 32.
- Front setback 20, clamped [0, 0.35D].
- Back clearance 8, clamped [0, 0.25D].
- Shelf side clearance 1, clamped [0, 12].
- Checkbox **Menaxho/ZËVENDËSO frontet ekzistuese**: when on and the CAD layout contains doors, original `Front` parts are erased on Apply (`erase_original_fronts!` :1001).
- "Merr dyert ekzistuese në CAD" (`importDoorsFromRefs`) imports the reference fronts as CAD doors.

### 1.8 Geometry generated on Apply (`generate_layout` :1306)
Everything goes into a root group named "AJ WARDROBE — INDUSTRIAL INTERIOR" (`GEN_DICT.generated=true`). Common values:

```
fs = clamp(front_setback, 0, 0.35*D)
bc = clamp(back_clearance, 0, 0.25*D)
sc = clamp(side_clearance, 0, 12)
y0 = env.front + fs
usable = max(D - fs - bc, 80)
X = env.left + e.x;  Z = env.bottom + e.z
```

| Element | Box (x, y, z, dx, dy, dz) | Role / code |
|---|---|---|
| divider (:1317) | `X, y0, Z, e.t, min(e.depth,usable), e.h` | Divider `WD5-DIV-n` "Ndarje vertikale n" |
| shelf (:1319) | `X+sc, y0, Z, max(e.w-2sc,20), min(e.depth,usable), e.t` | Shelf / ShelfMovable `WD5-SH-n` |
| drawer extra L/R panel | `env.left+zone_x(+zone_w-rp), env.front-18, Z, lp|rp, 18, e.h` | FillerPanel `WD5-FILL-L/R-n` |
| drawer side_panels mode | L: `X-pt, y0, Z, pt, pd, ph`; R: `X+e.w, …`, with `pt∈[6,min(w/4,60)]`, `pd∈[100,usable]`, `ph∈[80,min(h,H-z)]` | FillerPanel `WD5-SIDE-L/R-n` "Panel anësor … — modul pa korpus" |
| drawer front (per drawer j) | `env.left+drawer_x+2, env.front-18+front_inset, base, max(drawer_w-4,40), 18, fh` | Drawer `WD5-DF-n` (2 mm reveal each side; thickness fixed 18) |
| drawer box (not fronts_only) | `bx=env.left+drawer_x+runner`, `bw=max(drawer_w-2·runner,80)`, `by=env.front+box_inset`, `box_d=min(clamp(box_depth, 120, min(depth,usable-20)), max(env.back-bc-by,120))`, `bz=base+18`, `bh=max(min(side_h, fh-24),50)` | grouped as component "Kuti sirtari n" (`GEN_DICT.drawer_box_assembly`) |
| ├ side L / R | `bx | bx+bw-side_t, by, bz, side_t, box_d, bh` | DrawerSide `WD5-DL/DR-n` |
| ├ back | `bx, by+box_d-back_t, bz, bw, back_t, bh` | DrawerBack `WD5-DB-n` |
| └ bottom | `bx, by, bz, bw, box_d, bottom_t` | DrawerBottom `WD5-D0-n` |
| filler_* (CAD) (:1390) | `X, env.front-e.t (-18 more for L/R), Z, e.w, e.depth, e.h` | FillerPanel `WD5-FILL-CAD-n` "Llajsne majtas/djathtas/lart" |
| foot (CAD) (:1396) | `X, env.front+depth/2, env.bottom-fh, dia∈[18,200], depth, fh∈[10,300]` | HardwareFoot (non-nestable) |
| door (:1399) | `X, env.front-door_t+inset, Z, e.w, door_t∈[8,40], e.h` | Front `WD5-DOOR-n`, `opening_side` |
| rod (:1404) | `X, env.front+ry, Z, max(e.w,40), dia, dia` (square section) | HardwareRail `WD5-ROD-n` (non-nestable) |

Drawer stacking:
- `drawer_x = zone_x + lp`, `drawer_w = max(zone_w - lp - rp, 40)`.
- Heights = custom CSV if `count` matches and `sum + gap(n-1) ≤ h+1`. Otherwise `auto = max((h - gap(n-1))/n, 60)`.
- `cursor` starts at Z and advances `fh + gap`.

Known construction simplifications (worth fixing in a port): the back width equals `bw`, so it overlaps the sides. The sides and back start at the bottom's Z, so they overlap the bottom thickness. The rod is a square box.

### 1.9 Create-from-zero wizard ("+ KRIJO DOLLAP TË RI" → "PËRGATIT CAD" → "KRIJO NGA KY CAD")
UI inputs (`prepareNewWardrobe` :587, validated by `wizardNum`):

| Field | Default | Range |
|---|---|---|
| W / H / D / panel t | 1800 / 2400 / 600 / 18 | 400–6000 / 700–4000 / 300–1200 / 8–40 |
| Zones | 3 | 1–5 (each zone must be ≥120 wide: `(w-2t-(n-1)t)/n`) |
| Door system | hinged | hinged, sliding (must be 2 fronts), glass, none |
| Front count | 1 (select 1–6) | Ruby forces ≥2: `[[count,2].max,6].min` |
| Gaps side/center/top/bottom | 3 / 4 / 3 / 3 | 0–30, step 0.5 |
| Fillers L/R/top | 0 | ≥0, no upper limit (v1.8.66) |
| Filler heights/depths | L/R H 2400, D 600; top W 0=auto, D 600; insets 0 (0–1200) | |
| Filler position | outside | outside, inside, flush_carcass, flush_fronts |
| Plinth / height | off / 100 | 40–250 |
| Feet / count / height / Ø / inset | off / 4 / 100 / 50 / 70 | {4,6,8} / 20–250 / 25–100 / 30–250 |
| Shelves per zone | 0 | 0–12, `z=zone.z+j*(zone.h-t)/(n+1)`, movable |
| Drawer zone / count / system | 0=none / 4 / full_box | count 2–7, system full_box or side_panels |
| Side panel t / pull-back from doors | 36 / 50 | 8–60 / 0–250 |
| Rod zone | 0=none | rod at `x+35`, `z+min(1650,h-100)`, `w=max(60,w-70)` |
| Gap between drawers | 3 | 0–20 |

Wizard interior env: `{left:t, right:w-t, bottom:t, top:h-t, front:0, back:d-8, width:w-2t, height:h-2t, depth:d-8}`. Wizard drawer: `dh=min(850, zone.h*0.48)`, `depth=max(250, id-inset)`, `panel_d=min(450,depth)`, `panel_h=min(600,dh)`.

**Carcass** (`build_new_carcass` :1580; W/H/D are clamped 400–6000 / 700–4000 / 300–1200, t 8–40):

| Part | Box | Code / name |
|---|---|---|
| SideLeft | `0,0,0, t,D,H` | `WD2-BODY-L` "Anësore majtas" |
| SideRight | `W-t,0,0, t,D,H` | `WD2-BODY-R` |
| Bottom | `t,0,0, W-2t,D,t` | `WD2-BODY-B` "Fundi" |
| Top | `t,0,H-t, W-2t,D,t` | `WD2-BODY-T` "Tavani" |
| Back | `t, D-b, t, W-2t, b, H-2t`, with b = clamp(back, 3, 18), default 8 | `WD2-BACK` "Shpina HDF" |

**Doors** (front_t 18, `open_w = W - 2·side - center·(n-1)`, `open_h = H - top - bottom`; it errors if `open_w≤0` or `open_h≤100`):
- **hinged** (:1603): `dw = open_w/n`, `x_i = side + i(dw+center)`, box `x_i, -18, bottom, dw, 18, open_h`. Role Front `WD2-FRONT-i` "Derë me bagllama i". `opening_side` is left for even i, right for odd i. Gaps are stored per door.
- **sliding** (:1609): rail = 12. Top track: `0, -18-12, H-t-12, W, 30, 12`. Bottom track: `0, -30, 0, W, 30, 12` (HardwareRail, non-nestable). `leaf_w = (W - 2·side + center)/2`. Leaf 1 at `side, -18, bottom`. Leaf 2 at `side+leaf_w-center, -30, bottom`, i.e. on track 2, with overlap = center gap.
- **glass** (:1617): frame_w 50, frame_t 22, aluminium material #101114, glass #303238 alpha 0.38. Per leaf:
  - stiles L/R are `50 × 22 × open_h` at `y=-22`;
  - rails T/B are `(dw-100) × 22 × 50`;
  - the pane is `(dw-100) × 3 × (open_h-100)` at `y=-11` (GlassPane, non-nestable);
  - metadata `corner_bevel_degrees=45`.
  - It errors if `dw ≤ 105` or `open_h ≤ 120`.
- **none**: no fronts.

**Feet** (`add_new_feet!` :1641): `inset=max(inset,Ø)`. It errors if `W < 2·inset+Ø` or `D < 2·inset+Ø`.
- 4 feet: `(inset,inset)`, `(W-inset-Ø,inset)`, `(inset,D-inset-Ø)`, `(W-inset-Ø,D-inset-Ø)`.
- 6 feet add the front/back middles `((W-Ø)/2, …)`.
- 8 feet add the side middles.
- Each foot is a 20-segment circle at z=-h, push-pulled h. Role HardwareFoot, non-nestable, `adjustable=true`.

**Plinth** (:1678): `0, -18, -h, W, 18, h`. Role Plinth `WD2-PLINTH-FRONT` "Coklla e përparme".

**Fillers** (`add_new_filler_panels!` :1690). Role `Filler`, codes `WD2-FILLER-L/R/T`.
- outside: left at `x=-L`, right at `x=W`, top at `z=H`; top width `tw` (0 → W), centred `x=(W-tw)/2`.
- inside / flush_carcass / flush_fronts: left at `0`, right at `W-R`, top at `H-T`, with width `W-L-R`.
- y starts at the inset; depth `= depth - inset`.
- `overall_width = W + (outside ? L+R : 0)`, `overall_height = H + (outside ? T : 0)`.
- Inconsistency: `create_new` shrinks the CAD envelope only when position == `inside`.

**create_new** (:1752) order:
1. new definition `"AJ Garderoba Industrial HHMMSS"`;
2. carcass;
3. feet, plinth, fillers;
4. envelope from the declared W/H/D (not from bounds, which include doors and fillers);
5. elements;
6. `generate_layout`;
7. material profile;
8. attributes;
9. `persist_wardrobe_production!`;
10. select + zoom.

**apply_layout** (:1797) on an existing wardrobe. If nothing is selected it falls back to `create_new`. Steps:
1. `make_unique` (deep, depth ≤8);
2. scan;
3. `remove_generated` (the root group);
4. purge orphan wardrobe definitions (4 passes);
5. erase original editable dividers/shelves (migration) and optionally the original fronts;
6. generate;
7. paint;
8. persist;
9. `sync_production_ui!` pushes a fresh cut list (`window.AJ.receiveCutList`).

### 1.10 Material profile
14 keys (`MATERIAL_PROFILE_KEYS` :1156): `body side_left side_right bottom top back shelf divider filler drawer_side drawer_back drawer_bottom drawer_front front`.
- An empty key falls back to `body` for all panel keys (not for back, drawer_front or front).
- Role → key map: `role_material_profile_key` :1241.
- An explicit per-drawer `drawer_front_material` wins over the profile.
- Each key has a "Finder" button that opens the core Material Finder.
- Extra buttons: "Kopjo KORPUSIN te panelet" and "Pastro override — AUTO".
- Stored as `GEN_DICT.material_profile_json`.
- Fallback materials: WARDROBE_BODY #E6E8EB, WARDROBE_FRONT #F2F0EB, WARDROBE_HARDWARE #858D98, WARDROBE_SLIDING_TRACK #777F8A, WARDROBE_ADJUSTABLE_FOOT #35383D.

### 1.11 CAD views, dimension chains, print
- **Dual view** (`#svg` interior + `#outerSvg` facade, viewBox 920×680). CSS order puts the facade on the left ("ANA E MAJTË — JASHTË / DYER") and the interior on the right ("ANA E DJATHTË — BRENDA / DIMENSIONE EDITUESE").
- Interior scale: `s=min(690/W, 510/H)·zoom`, with wheel zoom between 0.55 and 3.2 (×1.12 per step).
- **Labels**: each zone shows `Zona p · W×H×D mm`. Each shelf, divider, filler and foot shows `TYPE [id] · w × h × d`. Drawer blocks show `n SIRT. [id] · W×H×D`.
- **Dimension chains** (render :643):
  1. **Clear-gap chain** per zone with shelves (green #087b57), 30 px left of the zone. It runs bottom → shelf1 → … → top. Each label `"### mm ✎"` is clickable (`editShelfGap` :665): a new clear gap moves the shelf. The new position must not exceed the zone or collide with the next shelf.
  2. Per shelf: width "RAFT W ### ✎" (orange #c07812). Per divider: "H ### ✎" and "X ### ✎" (`editDividerDimension` :666).
  3. Overall interior W (top and bottom), H (left) and D. These are editable via `editCadDimension` (:721; value 100–6000). Changing W or H **scales every element and zone proportionally**. Outer `BOOT.width = interior + 2t` and `depth = interior + 8`.
  4. Root-bay chains: widths above the cabinet and heights to the left (blue #075da8), drawn when there are more than one.
- **Facade**: the carcass outline plus explicit CAD doors. Otherwise it previews the wizard door system: glass gets an inner frame, hinged gets a handle line, plus a caption "FASADA • ME BAGLLAMA / RRËSHQITËSE / XHAM / ALUMIN / PA DYER".
- **3D orbit** (render3DView :694): a dependency-free painter's-algorithm SVG. Yaw -0.68 and pitch 0.28 initially; zoom 0.35–3.5; Shift-drag pans. Presets: front, left (yaw -1.45), right, top (pitch 1.05), inside (yaw 3.05).
- **PDF/print** (`exportWardrobePdf` :704): clones both SVGs, strips the data attributes, and adds print-safe CSS. It builds a zone table (`# · zone · X · Z · W · H · D`) and an element table. Output is downloaded as `AJ_Garderoba_PRO_Dimensionet_CAD.html` (the user prints it to PDF). If the download is blocked, it falls back to a textarea.
- **Drafts**: `{schema:'AJ_WARDROBE_DRAFT', version:1, created, outer, wizard, elements, zones, env, material_profile, settings}`, saved as JSON through the Ruby save panel. On load: file ≤5 MB, dimensions in wizard ranges, ≤3000 elements, ≤200 zones.
- **Metrics**: element count, shelves (non-boundary), dividers, total drawers.

### 1.12 Outputs / BOM
- Every part carries `attrs()` (:1034): code, name, role, material, decor, `grain=auto`, `edge_json='{}'`, `cut_length/width/thickness_mm` (box dims sorted desc), `nestable=true`, `wardrobe_designer=true`, `wardrobe_designer_version`, `source=wardrobe_pro`, `wardrobe_component_part=true`. Definitions are named `"AJWD <code> — <name>"`.
- `wardrobe_production_snapshot` (:1469) walks all parts. It skips ApplianceVolume, GolaAssembly, HingeCup, HingePlate and technical placeholders. Rows: code, name, role, role_sq, L/W/T, qty 1, material (per-part > role profile > definition > visual), decor, SketchUp colour/texture, grain, edge, `nestable` (default: not Hardware*). Kind is front/back/filler/body.
- `persist_wardrobe_production!` writes `AJ_CABINET_SYSTEM.wardrobe_parts_json`, plus part_count, `wardrobe_production_ready`, and `wardrobe_optimizer_sync_at`.

---

## 2. Corner Cabinet Editor PRO

### 2.1 Purpose
It edits and converts corner cabinets: blind/link corners, L ("FAME"), folding ("R-LINE", wall FOLD), wall L, and the native under-stairs families. For blind corners there are **surgical zone applies** that resize the front, post and blind panel in place without rebuilding the carcass ("BLIND LOCK").

### 2.2 Families (`FAMILIES` corner_cabinet_editor_pro.rb:11-122)
Each family has `{id, name, kind: blind|l|fold|under_stairs_slope|under_stairs_step, side: left|right, source: catalog|gola, layout: 1d|1dr1d|2dr1d|3dr, installation: wall?}`.

| Family group | IDs | Notes |
|---|---|---|
| Legacy blind | `CORNER-BLIND-900-L/R` | |
| Blind PRO 900 | `CORNER-BLIND-PRO-900-{L,R}-{1D,1DR1D,2DR1D,3DR}` (8) + GOLA `G25-CORNER-BLIND-PRO-900-…-ANTH/BLACK` (8) | v1.8.2 |
| Link corner (blind + 120×18 link strip) | `CORNER-LINK-{800,900,1000,1100}-{L,R}-{4 layouts}` (32) + GOLA `G25-CORNER-LINK-…-ANTH` (32) | v1.8.4; template has a `CornerReturnPanel` "Lajsnë / panel lidhës këndi" of 684×120×18 and two `TOP-TR` stretchers instead of a top |
| L corner | `CORNER-FAME-805-L/R` | 805×720×805, 16 mm board; split L bottom/shelf A+B; 2 fronts 280 wide at 90° |
| Folding | `CORNER-RLINE-756-L/R` | 756×716×756, two hinged leaves 291 wide with a 180° bifold hinge |
| Wall blind | `WALL-CORNER-BLIND-{800,900}-{L,R}` | installation=wall |
| Wall L PRO | `WALL-CORNER-L-{600,650,700,800}-{L,R}` | arm depth 330 (v1.8.8); top/bottom A+B; 2 fronts at 90° |
| Wall L folding | `WALL-CORNER-FOLD-{600..800}-{L,R}` | H 720, arm 330, `AJ-CORNER-BIFOLD-180` hardware (v1.8.9) |
| Under stairs (native) | `UNDER-STAIRS-SLOPE-L/R`, `UNDER-STAIRS-STEP-L/R` | built by `build_under_stairs_definition` |

Templates live in `aj_cabinet/data/templates/<ID>.json` (GOLA variants in `data/gola/`). The structure is `{code, category, name, spec{width_mm,height_mm,depth_mm,material_thickness_mm,front_thickness_mm,back_thickness_mm,…}, base_dims, boxes[{code,role,v:[[x,y,z]…]}], parts[{code,name,role,length,width,thickness,quantity,d:{w:[kL,kW,kT],h:[…],d:[…]}}], hardware, warnings}`. `d` gives the linear coefficients: how a part's length/width/thickness grow with ΔW, ΔH, ΔD. They are built by the core engine (`build_parametric_definition` / `build_gola_definition`).

Hardware presets (`HARDWARE` :123) are written only to the BOM as a `CornerHardware` row: none, LeMans II front 450/500/600 (min W 820/920/965), Carousel 3/4 800/900, Revo 90° 800/900, Blum SPACE CORNER 900–1200, Half carousel 900/1000, Hettich Orta 450, Moving Corner 500, Salso 500.

### 2.3 UI inputs (corner_cabinet_editor_pro.html; boot :508)
| Field | Default | Notes |
|---|---|---|
| Model (family) / Montimi | current / base | base or wall; wall families force wall |
| W total / H max / D / panel t | 900 / 720 / 560 / 18 | |
| Front zone W ("Pjesa me derë") | 450 | editing it triggers `recalcFromDoor` (W total follows) |
| Blind zone W ("Pjesa e verbër") | 380 | editing it triggers `recalcFromBlind` (door follows) |
| Post W ("Shtylla / lajsna") | 70 | |
| Gap DERË↔SHTYLLË | 4 | 0–20, step 0.5 |
| Front side gap | 2 | 0–20 |
| Front setback / blind offset | 0 / 0 | Y shifts |
| Top traverse depth | 100 | 60–160 |
| Second post 90° ON/OFF, arm length, thickness, offset | OFF, 70 (=post W), 18, 0 | thickness 1–60 |
| Return panel ON/OFF, W, H, t, offset, angle | OFF, 100, 720 (=H), 18, 0, 90 | |
| Under-stairs: low H, front gap, door count, step count | 0.45·H, 2, 3 (1–8), 4 (2–10) | |
| Shelves total / shelf depth | 1 (1–12) / 560 (D-10) | |
| Corner hardware | none | disabled for under-stairs |
| Custom parts list | name, x, y, z, dx 300, dy 560, dz 18 | ≤40 parts, role CustomPanel |

The live summary line is `W = GAP ANËSOR + DERË + GAP + SHTYLLË + BLIND`. It turns red if the difference exceeds 1 mm.

### 2.4 Blind corner zone math (BLIND LOCK)
```
W = outer_gap + door + door_post_gap + post + blind      (|diff| ≤ 1.0 mm)
blind ≥ 50, post ≥ 10, door ≥ 50, gaps ∈ [0,20]          (validate_zone_math! :421)
LEFT  side: front_x = outer;  post_x = outer + door + gap;  blind_x = post_x + post
RIGHT side: blind_x = 0;      post_x = blind;              front_x = blind + post + gap
```
- When the editor opens (`payload` :197), the real W is authoritative. If the stored zones don't add up, `door = W - post - blind - gap - outer` (min 50).
- Widths come from the settings, then definition attributes, then geometry by role (`CornerPost`, `Front`, `CornerBlindPanel`), then a fallback.
- The outer gap is read from the actual front position, clamped 0–20.

Apply scopes (`merge_apply_scope` :435). The UI auto-detects them in `zoneChangedScope` and has explicit buttons:

| Scope | Button | Recomputes |
|---|---|---|
| blind | APLIKO VETËM BLIND — DERË AUTO | door = W - outer - gap - post - blind |
| door | APLIKO VETËM DERË — BLIND STATIK | W = outer + gap + post + blind + door |
| post | APLIKO SHTYLLË / 90° + GAP — DERË AUTO | door from the new post/gaps (+ 90° post settings) |
| total | APLIKO W TOTAL — BLIND STATIK | door absorbs ΔW |
| zones | APLIKO ZONAT … PA RINDËRTUAR KORPUSIN | all values, door derived |
| all | APLIKO NË MODEL + PRODHIM | full rebuild; used only when family, installation, H, D or t changed (`blindStructuralRebuildNeeded`) |

**Surgical apply** (`apply_zone_in_place` :957):
1. `make_unique`;
2. check the required roles Front / CornerPost / CornerBlindPanel;
3. `resize_carcass_width_in_place!` (:823): SideRight moves to the new W. Bottom, Shelf, Back, Top, Stretcher, DrawerFrontBack, DrawerBottom and GolaAssembly are resized only if their span ≥ max(0.28·oldW, 80); their margins are kept;
4. `apply_blind_corner_geometry_surgical!` (:926) scales fronts, post and blind in X only;
5. `ensure_base_corner_traverses!`;
6. 90° post;
7. return panel.

It aborts if W changed but no carcass part could be resized.

**Rebuild path** (`rebuild_family` :663): load the template, then apply `family_overrides`: thickness = panel (except Back and DrawerBottom), Front width = door, CornerBlindPanel width = blind, CornerPost width = post. Wall installation sets `plinth_enabled=false`. Build, then `apply_blind_corner_geometry!` (erase-and-recreate variant: fronts get `y + blind_front_setback`, blind gets `y + blind_offset`). Then traverses, then replace the instance (same transform, floor-aligned).

### 2.5 Extra corner parts
- **Top traverses** for base corners (:868). There is never a full top. Traverse depth `td = clamp(top_traverse_depth, 60, min(D/2-5, 160))`. Front traverse: `x0..x1` (inner faces of the sides), `y 0..td`, `z=H-t`. Rear traverse: `y D-td..D`. Codes `CE-TOP-TRAVERSE-F/R` "Traversa sipër — përpara/prapa". If two exist they are resized in place to keep their PIDs (`SURGICAL_KEEP_PID`). Otherwise a full top is converted (`MIGRATED_FROM_TOP`).
- **CornerPost90** (:597, "Shtylla shtesë 90°", `CE-CORNER-POST-90`). It sits outside the carcass in front of the main post: `x = left ? post.max_x - th : post.min_x`, `y = post.min_y - offset - len`, `z = post.min_z`, size `th × len × post_height`. `len ∈ [10, min(D+50, 1000)]`. Edges are 1 mm all round. Stored in `corner_second_post_90_json {enabled, side, length_mm, thickness_mm, offset_mm, connected_to:'CornerPost', angle_deg:90, placement:'OUTSIDE_FRONT'}`.
- **Return / link panel** (:635, `CE-RETURN-PANEL` "Panel kthyes / lidhës këndi"): `x = left ? door+post-t : blind`, `y = max(offset,0)`, `z = 18`, size `t × rw × min(rh, H-36)`. The angle is metadata only.
- **Extra shelves** (:684): `count-1` copies at `z=(i+1)·H/count`. They copy the template shelf footprint (CornerShelfA+B for L/fold, Shelf for blind). Fallback: full width `t..W-t`, depth = shelf_depth. Codes `CE-SHELF-i[-seg]`.
- **Custom panels** (:720): ≤40, `CE-CUSTOM-i`, material from the sides.
- Default edges for generated parts: front 1 mm, back none, left/right 0.4 mm.

### 2.6 Native under-stairs families (`build_under_stairs_definition` :337)
Inputs: W, H (the high end), D, t ∈ [6,40], low = clamp(low_height, 4t, H-3t), gap ∈ [0,10], door count 1–8, steps 2–10, side (left = high on the left).

```
delta = H - low;  angle = atan2(delta, W);  slope_len = √(W²+delta²)
top_at(x) = high_left ? H - delta·x/W : low + delta·x/W
```
- Bottom `t,0,0, W-2t, D, t` (`US-BOTTOM`). Sides of height `top_at(0)-t` and `top_at(W)-t` (`US-SIDE-L/R`).
- **Slope**:
  - The top is an XZ polygon prism `[(0,lh-t),(W,rh-t),(W,rh),(0,lh)]` (`US-TOP-SLOPE`, shape SLOPED_STRIP, `cut_length=slope_len`, `cut_angle_deg=angle`).
  - The back is a trapezoid (`US-BACK-TRAP`, back_t = min(8,t)).
  - The fronts are n trapezoids: `seg=W/n`, `x0=i·seg+gap/2`, `x1=(i+1)·seg-gap/2`, top `top_at(x)-gap/2` (≥20), bottom at gap/2, at `y=-t` (`US-FRONT-i`).
- **Step**: steps of width `sw=W/steps`. Each has a horizontal top `US-STEP-TOP-i` at `top_at(centre)-t` and a vertical riser `US-STEP-RISER-i` (role Divider) between consecutive heights. The back follows the step silhouette (best effort). Fronts are one rectangle per step.
- Shelves: `count-1` full-width shelves at `z = t + (low-2t)·i/count`. They always stay below the low end.
- Attributes: `cabinet_type=under_stairs`, `AJ_CORNER_EDITOR_PRO.{under_stairs, slope_angle_deg, slope_side, family_kind}`.

### 2.7 Outputs
`generated_rows` (:1029) adds the shape, `cut_angle_deg`, `cut_angle_edge` and `slope_side`, with the note "kënd prerjeje X°". `merge_rows` appends `CORNER-HW-<ID>` (non-nestable) when a hardware preset is set. Library buttons: create folder, open folders, save cabinet (see §6.3).

---

## 3. AJ Under Stairs Studio PRO (transform existing cabinets)

### 3.1 Purpose
It takes one or more existing AJ cabinets (for example a run of wardrobe or base modules) and cuts them under a stair line. Each panel is clipped to the real slope. The original definition is kept for RESET and re-edit, and authoritative production rows are written with angle metadata.

### 3.2 UI (under_stairs_studio_pro.html)
1. **Selected cabinets**: count, envelope W/H/D, names, "Rifresko selektimin".
2. **Slope**:
   - Mode `manual` (H1/H2) or `picked` (2 mouse points / Edge).
   - High side: right (default) or left.
   - H1 low = `min(500, max(0.45·H, 150))`.
   - H2 high = envelope height (default 1900).
   - Clearance from the stair: 10 (0–300).
   - The computed angle is read-only: `atan2(|H2-H1|, W)`.
   - Buttons: "Cakto 2 pika me maus", "Përdor Edge të selektuar", "Pastro pikat".
3. **Production** (fixed, always on):
   - keep the original definition;
   - write `cut_angle_deg` + `polygon_points_mm`;
   - sync to Cut List/Nesting;
   - real trapezoid Front/Back;
   - angle-cut report.

   Buttons: "APLIKO NËN SHKALLË", "RIKTHE ORIGJINALIN", "Hap Cut List", "Raport Prerje në Kënd".

### 3.3 Slope line
- **Reference envelope** (:81): all selected instances' bounding boxes in the **first instance's local frame**. This gives one continuous slope across a run.
- **Manual line** (:264): `P1=(xmin, floor+H_left-clearance)`, `P2=(xmax, floor+H_right-clearance)`, transformed to world.
- **Picked line**: the two world points, shifted −clearance in **world Z**.
  - Two-point tool (`TwoPointSlopeTool` :1258): InputPoint picking; a gold preview line with the live angle `atan2(|dz|, √(dx²+dy²))`; rejects points less than 1 mm apart.
  - Edge mode: the selected Edge's endpoints through `model.edit_transform`.
- **Per cabinet** (`line_in_cabinet` :291): `z = a·x + b` in local mm, `a=(z2-z1)/(x2-x1)`. It requires |dx| ≥ 0.5. Angle = `atan2(|dz|,|dx|)`. Side = right if z rises with x. Apply rejects angles below 0.1° or above 89°.

### 3.4 Panel transformation (`replacement_for` :786)
- Part candidates: a role or code is present; the role does not match `SKIP_ROLE_RE` (hardware, hinge, handle, mechanism, gola, profile, glass, led, foot, leg, accessory, drawer system/rail, cnc decoration); `nestable≠false`; and the role matches `PANEL_ROLE_RE` or thickness > 0.5.
- The thickness axis comes from the role: front, door or back → Y; side or divider → X; shelf, bottom, top or stretcher → Z. Otherwise it is the smallest extent.
- **Y-axis (fronts/backs)**: if the line is ≥ zmax at both ends, the part is unchanged. Otherwise the rectangle is clipped with a Sutherland–Hodgman half-plane (`z ≤ line`, :500).
  - Area <1 → removed.
  - Else a polygon prism; shape TRIANGLE / TRAPEZOID / RECT / POLYGON.
  - Meta: `cut_angle_edge=TOP_SLOPE`, `technical_mode=OUTLINE_TRAPEZOID`, left/right/low/high heights, `slope_edge_length_mm`.
- **Z-axis Top** (`top_strip_context` :707): a sloped strip with the top at `min(line, zmax)` at each end. The underside is offset down by `t·√(1+a²)`, so the true normal thickness equals the board. The ends stay square in X. Meta `SLOPED_STRIP`, `cut_length=strip length`, `technical_mode=SLOPED_TOP`.
- **X-axis sides/dividers**: pick the top strip with the most X×Y overlap. The profile's upper edge is the strip's lowest intersection at each vertex X (falls back to the line offset by the top thickness). Shape `RECT_BEVEL` (or `RECT_BEVEL_COMPOUND` with more than 4 vertices). Meta `TOP_BEVEL`, `support_offset_mm`, `panel_depth_mm`, `bevel_run_thickness_mm`. Unchanged if the profile equals zmax everywhere.
- **Other horizontals (shelves/bottom)**: kept to the X interval where line ≥ zmax (`interval_under_line`). Removed if empty; otherwise shortened to a RECT.
- Common metadata: `cut_angle_from_horizontal_deg`, `cut_angle_from_square_deg = |90-angle|`, `slope_run_mm`, `slope_rise_mm`, `polygon_points_mm` (normalised to the min corner, JSON), `polygon_plane` (XZ or THICKNESS_XZ), `source=under_stairs_studio_pro`, `under_stairs=true`.

**Non-destructive workflow** (`transform_instance!` :911):
1. If already enabled → restore the source instance first.
2. `make_unique`; store `backup_definition_guid/name`.
3. `deep_make_unique!`.
4. Collect, replace or remove parts (per-part errors become warnings).
5. Write settings `{mode, low/high, side, clearance, line, changed_codes, removed_codes, warnings}`.

RESET re-instantiates the backup definition with the same transform. It warns: do not Purge Unused.

### 3.5 Outputs
- `generated_rows` (:1033) adds the geometry fields to the cut row, with the note "SHAPE; skaji TOP_SLOPE X° ndaj horizontales / Y° nga 90°". `merge_rows` removes the changed, removed and replacement codes from the base rows and appends the replacements.
- **Angle cut report** (`print_angle_cut_report` :1220, A4 landscape): one card per angled part, except sloped tops.
  - Trapezoid panels get an outline SVG with width, left H, right H and sloped-edge length.
  - Sides/dividers get a bevel SVG: the side view plus the true profile in thickness, with angle from horizontal and from 90°.
  - Spec grid: blank L×W×T, H left/right, sloped edge, angles, material, thickness.
  - The cut note is in Albanian.

---

## 4. Door Editor PRO Industrial (split or convert existing fronts)

### 4.1 Purpose
Select a cabinet, pick one of its `Front` parts, then:
- **DERË**: split it into 1–6 doors, vertically or horizontally, with manual sizes and opening;
- **SIRTAR**: convert it into 1–12 complete drawers (front + box);
- **OFF**: restore it.

The source front is **hidden, not deleted**. A snapshot of it is stored so it can be restored.

### 4.2 UI (door_editor_pro.html)
- Front list: generated parts are excluded (`collect_fronts` :41).
  - Width = max(dx,dy), thickness = min(dx,dy), height = dz.
  - Key = part code, or `FRONT-PID-<pid>`.
- DOOR mode:

| Field | Default | Range |
|---|---|---|
| Total width / height | source front | >0 (a warning shows when larger than the source) |
| Ndarja | vertical | vertical (side by side) / horizontal (stacked) |
| Count | 1 | 1–6 |
| Gap | 2 | 0–20 |
| Thickness | source (18) | |
| Manual sizes CSV | empty = auto | |
| Offset W / Z / Inset | 0 / 0 / 0 | inset 0–100 |
| Opening | pair | pair (even=left, odd=right), left, right, fixed |
| Hinge count | 0 = auto | 0–8 (metadata only) |

- DRAWER mode: count 3 (1–12), gap 3, side/back/bottom 16/16/8, side height 120 (50–500), runner 12.5, box depth 0=auto, front inset 0 (0–100), box inset 45 (0–150).

### 4.3 Geometry (`apply` :221, `apply_drawers` :307)
- `parse_sizes` (:179): `available = total - gap·(n-1)`. Auto = equal split. Manual = n values; error if `sum > available+0.5`; if `sum < available` the **last piece absorbs the remainder**.
- Door i is placed at `min corner + offset_w + cursor` along the width axis (X or Y, whichever is larger) and `z = min_z + offset_z (+cursor if horizontal)`. Thickness lies along the other horizontal axis.
- `inset` shifts towards the cabinet centre (sign from the definition centre against the front centre).
- Code `DE-<key>-i`, name "Dera i — <source>", role Front. The source edge banding is kept (default 1 mm all round). Cut L/W = sorted w/h. Meta: `opening_side`, `hinge_count`, `door_inset_mm`.
- Drawers:
  - `fh = max((H - gap(n-1))/n, 40)`. Each front spans the full source width (no reveal) and sits at `front_inset` inward (role Drawer `DE-DR-<key>-Fi`).
  - Box: `box_w = max(W - 2·runner, 80)`; `bh = max(min(side_h, fh-24), 50)`; `bz = z + front_t`.
  - Box depth auto = `max(depthExtent - box_inset - 35, 120)`, clamped ≤ `depthExtent - box_inset - 20`. The box starts `front_t/2 + box_inset` behind the front centre.
  - Parts are L/R sides, a back and a bottom (codes suffixed L/R/B/D). Box materials come from the `body` role profile (default "Iverpllak / Melamin" / "Bardhë").
- `configs_json[key]` stores the full request (mode door or drawers). `snapshots_json[key]` stores the source box, attrs and material. OFF (`disable_source`) removes only that key's generated parts and unhides the source. RESET restores everything.

### 4.4 BOM
`generated_rows` gives `role_sq` labels: Front sirtari, Anësore sirtari, Prapa sirtari, Fundi sirtari, Dera / Fronti. `merge_rows` drops replaced `Front` codes from the base rows.

---

## 5. Front styles

### 5.1 Front Editor / Generator PRO (`front_editor.html`, core `aj_cabinet/main.rb:1569-1760, 11171-11330`)
It works per front code and is stored as **part overrides**, then the cabinet is rebuilt (`rebuild_with_part_overrides`).

| Field | Default / range |
|---|---|
| Door width / height | current; >0 |
| Inset ("Fut derën brenda") | 0; 0–100. Presets 0 / 10 / 20 (2 cm) / 30 |
| Anchor X | center / left / right |
| Anchor Z | center / bottom / top |
| Corner preset buttons | top (two upper corners), left, right, bottom, all, none |
| Corner mode | round (Hark / radius), chamfer (Prerje 45°), square |
| R / size | 50 |

- Overrides: `front_width_mm`, `front_height_mm`, `front_inset_mm`, `front_anchor_x/z`, `front_corners{top_left,top_right,bottom_right,bottom_left:{mode,value_mm}}`, `geometry_override=true`, plus the cut length/width synced.
- Geometry (`front_profile_polygon_mm` :1580): corner value is clamped to `min(w,h)/2 - 0.1`. A round corner becomes an arc with `clamp(ceil(r/8), 4, 18)` segments; a chamfer becomes 2 points; square is a single point. The order is TL → TR → BR → BL. The polygon is extruded through the front thickness. Inset moves the front inward, opposite to the outside normal.
- "Apliko vetëm stilin + inset te të gjitha frontet" copies the corners and inset to every Front.

### 5.2 Frame & panel / CNC front catalogue (`CNC_FRONT_MODELS`, core main.rb:9951)
There are 201 models in 22 families: Klasik Industrial, Shaker (Industrial/Special), Panel, Hark (Premium), Katedrale, Gjeometrik (Premium), Vija (Vertikale/Horizontale/CNC), Diagonal, Lamela, Chevron, Kombinuar, Sirtar, Modern (CNC), Premium. Each model is data, and the decoration is routed as grooves on the door face (it does not change the door body):
- `frames: [[inset_mm, rail_width_mm, depth_mm], …]`: concentric rectangular profile grooves (e.g. "001 Klasike Tradicionale 57 mm" = [[30,3.2,1.4],[43,2.4,1.8]]).
- `splits: [["v"|"h", ratio, rail_mm, depth_mm], …]`: division bars (e.g. "011 Dy Panele Vertikale" = [["v",0.5,8,1.7]]). They sit 42 mm in from the edge, with ratio clamped 0.08–0.92.
- `panel_pocket: {shape: rect|soft_arch_top|soft_arch_both|cathedral, border_mm, depth_mm}`: a recessed centre panel (Shaker 57.2 / 42 mm). If a pocket exists, splits are skipped.
- `motifs: [[kind, size, rail, …, depth]]`, with kinds diamond, x, flutes_v/h, flutes_diag_pos/neg, chevrons_up/down, fan_top/bottom, soft_arch_top/bottom, cathedral_top. `motifs_on_panel` routes them on the pocket floor.
- Depth limits: shallow = clamp(0.28·T, 0.8, 4); deep (pocket) = clamp(0.48·T, 1, 9).

Glass fronts: wardrobe glass doors (§1.9). Glass-frame parts carry `door_type=glass_frame`; v1.8.68 makes the door animation propagate to frame/pane parts through a matching `target_part`.

---

## 6. Custom Part Editor PRO and personal library

### 6.1 Custom Part Editor (`custom_cabinet_part_editor_pro.rb`)
- It opens from the modular editor (`kind=='custom_parts'`, core main.rb:1131/9641) and adds free panels to **any** cabinet as an additive overlay.
- Table rows: `{name, role, preset, x, y, z, dx, dy, dz, edge?}`, ≤80 rows. New-row default: dx 300, dy = cabinet D, dz = panel t.
- Roles: CustomPanel, Shelf, Divider, FillerPanel (Lajsne / panel lidhës), Back, Front, Bottom, Top.
- Presets (JS `preset()`), with W, H, D, t taken from the cabinet:

| Preset | x, y, z, dx, dy, dz |
|---|---|
| left_side | 0,0,0, t,D,H |
| right_side | W-t,0,0, t,D,H |
| shelf | t,0,(H-t)/2, W-2t,D,t |
| center_divider | (W-t)/2,0,t, t,D,H-2t |
| back | 0,D-t,0, W,t,H |
| blind_filler_left / right | 0 (or W-100),0,0, 100,t,H (FillerPanel) |

- Quick buttons: "+ LAJSNE BLIND", "+ RAFT", "+ NDARËSE", "+ PANEL CUSTOM", "APLIKO NË WORKPLACE + PRODHIM", "HIQ PANELET CUSTOM".
- Apply (:178) deletes the previously generated parts and creates codes `CP-001…`. The material/decor comes from the role profile (`aj.material_role_for`). The visual material is copied from a matching role. Default edge: front 1 mm, back none, left/right 0.4 mm.
- Settings `{parts}` are stored in `settings_json`, along with `custom_part_count` and `bom_refresh_at`.

### 6.2 Corner custom panels
These are a simpler variant inside the Corner editor (§2.5).

### 6.3 UserComponentLibrary
- Root folder: `%USERPROFILE%\Documents\AJ Cabinet Studio\Komponentat e mia`. It is registered with Armend Component Finder.
- Functions:
  - `create_folder`: prompts for a name, default "Korpuset e mia". Names are sanitised and capped at 80 characters.
  - `save_component`: choose folder, then name, then `definition.save_as(.skp)`; then refresh the Finder index.
  - `open_root`.

---

## 7. Under-the-hood behaviours shared by all editors
- `find_target(pid)`: tries the persistent id, then `ArmendiCabinetStudioPro.selected_cabinet`, then (wardrobe only) the active edit path.
- Every apply runs inside `start_operation … commit_operation` (single undo) and aborts on error.
- Shared definitions are always made unique before editing (`make_unique`, plus a deep version for nested parts). This stops other instances from changing.
- The HtmlDialog bridge uses `sketchup.<callback>(JSON)` → Ruby → `window.<Ns>.result({ok,message,pid,bootstrap})` or `.error(msg)`. Namespaces: `AJWardrobe`, `CornerPro`, `UnderStairs`, `DoorPro`, `FrontEditor`, `CustomPartPro`.
- UI language is Albanian. Theme comes from `Sketchup.read_default('AJStudioPro','theme')`: graphite, midnight, ivory, ocean or forest.

---

## 8. Attribute dictionaries (persisted on SketchUp entities)

### 8.1 Part level — `AJ_CABINET_PART` (instance **and** definition)
`code, name, role, material, decor, grain, edge_json, cut_length_mm, cut_width_mm, cut_thickness_mm, nestable, source`. Tool-specific additions:
- Wardrobe: `wardrobe_designer`, `wardrobe_designer_version`, `wardrobe_component_part`, `wardrobe_element_id`, `zone_id`, `zone_boundary`, `hole_pitch_mm`, `drawer_index`, `front_height_mm`, `drawer_front_inset_mm`, `drawer_front_material`, `drawer_box_inset_mm`, `drawer_panel_thickness_mm`, `drawer_filler_side`, `drawer_filler_width_mm`, `filler_side`, `panel_thickness_mm`, `door_inset_mm`, `opening_side`, `rod_front_offset_mm`, `rod_diameter_mm`, `foot_height_mm`, `foot_diameter_mm`, `door_type`, `door_index`, `gap_*_mm`, `track`, `overlap_mm`, `frame_color`, `frame_width_mm`, `corner_bevel_degrees`, `smoked_glass_opacity_percent`, `plinth_height_mm`, `filler_width/height/depth_mm`, `filler_position`, `flush_mode`, `front_depth_offset_mm`, `back_thickness_mm`, `door_system`.
- Corner / under-stairs: `corner_editor`, `shape`, `cut_angle_deg`, `cut_angle_edge`, `slope_side`; Under-Stairs Studio also writes the `polygon_*`, `*_height_mm`, `slope_*`, `technical_*`, `support_offset_mm`, `panel_depth_mm` and `bevel_run_thickness_mm` fields from §3.4.
- Door: `door_editor`, `door_editor_version`, `source_key`, `opening_side`, `hinge_count`, `door_inset_mm`, `drawer_index`.
- Custom: `custom_part_editor`.
- Front editor: `front_width_mm`, `front_height_mm`, `front_inset_mm`, `front_corners_json`.

### 8.2 Cabinet definition — `AJ_CABINET_SYSTEM`
`aj_component, source, code, name, category, cabinet_type, width_mm, height_mm, depth_mm, panel_thickness_mm, material, part_count`.
- Wardrobe: `wardrobe_parts_json`, `wardrobe_parts_count`, `wardrobe_pro_component`, `wardrobe_production_ready/version`, `wardrobe_optimizer_sync_at`, `role_materials_json` (read).
- Corner: `corner_blind_geometry_engine`, `corner_side`, `corner_front/post/blind_width_mm`, `corner_door_post_gap_mm`, `corner_front_side_gap_mm`, `corner_second_post_90_json`, `corner_return_panel_json`, `corner_top_mode` (TWO_STRETCHERS), `corner_top_traverse_depth_mm`, `corner_hardware_preset`, `corner_editor_ready`, `corner_zone_apply_mode`, `corner_blind_locked`, `corner_total_width_mm`, `under_stairs`, `cut_angle_deg`.
- Under-Stairs: `under_stairs`, `under_stairs_pro`, `cut_angle_deg`, `slope_side`.
- Custom: `custom_part_editor_ready`, `custom_part_count`, `bom_refresh_at`.

### 8.3 Tool dictionaries
| Dict | Keys |
|---|---|
| `AJ_WARDROBE_DESIGNER_PRO` | definition: `wardrobe_editor_enabled`, `last_layout_json {elements,zones,settings,envelope}`, `new_wardrobe_settings_json`, `material_profile_json`, `material_profile_version`, `managed_doors`, `erased_original_fronts`, `migration_removed_parts`, `back_thickness_mm`, `door_system`, `door_gap_{side,center,top,bottom}_mm`, `feet_enabled/height_mm/diameter_mm/count`, `plinth_enabled/height_mm`, `overall_width/height_mm`, `filler_position`, `new_wizard_fillers_json`. Group/defs: `generated`, `version`, `wardrobe_part_definition`, `part_code`, `drawer_box_assembly`, `drawer_index`, `zone_id`, `drawer_box_temp`, `wardrobe_foot`. |
| `AJ_CORNER_EDITOR_PRO` | `enabled`, `version`, `settings_json` (the full `settings_hash`, :764), `generated`, `generated_definition`, `corner_second_post_90`, `corner_top_traverse`, `corner_safe_width_resize_from/to_mm`, `corner_top_update_mode`, `under_stairs`, `slope_angle_deg`, `slope_side`, `family_kind` |
| `AJ_UNDER_STAIRS_PRO` | `enabled`, `version`, `settings_json`, `changed_codes_json`, `removed_codes_json`, `backup_definition_guid`, `backup_definition_name`, `generated`, `generated_definition` |
| `AJ_DOOR_EDITOR_PRO` | `enabled`, `version`, `configs_json {key:{mode,…}}`, `snapshots_json`, `generated`, `source_key`, `hidden_source`, `generated_definition` |
| `AJ_CUSTOM_CABINET_PART_EDITOR_PRO` | `enabled`, `version`, `settings_json {parts}`, `generated`, `generated_definition` |

---

## 9. Changelog highlights relevant to behaviour (source/ root)
- v1.8.2: Blind Corner PRO families, return panel, standard drawer editor (front gap, reveals, box deductions).
- v1.8.3: Wall L 650/700 and wall blind 800/900.
- v1.8.4: 32+32 parametric link corners with a real 120×18 link strip.
- v1.8.7: CornerPost90.
- v1.8.8: CornerPost90 moved outside the carcass; wall-L arm depth 330.
- v1.8.9: wall L folding with a 180° bifold.
- v1.8.26: consolidated wardrobe wizard (door systems, gaps, fillers, feet; envelope from the declared W/H/D).
- v1.8.27: mouse placement cards.
- v1.8.28: quick-edit modal + clickable W/H/D.
- v1.8.29: auto zones from full-height dividers (≥80 mm rule).
- v1.8.30: W×H×D labels + PDF report.
- v1.8.31: report downloaded as HTML; side-panel drawer width.
- v1.8.33: print-safe SVG.
- v1.8.34: bay dimension chains; no double subtraction of the side panel.
- v1.8.35: side panels visible in CAD/3D; mode switch moves x/w by ±pt.
- v1.8.36: 1-zone option + dual view.
- v1.8.37: 3D orbit + "+ KRIJO DOLLAP TË RI".
- v1.8.41: editable clear-gap chains.
- v1.8.64: legacy 36 mm drawer side panels restored; drawer width tied to the zone.
- v1.8.66: no artificial filler limits.
- v1.8.68: flush filler modes + glass frame animation link.

Every changelog states the build was validated only by syntax checks and was **not** run inside SketchUp.

---

## Port notes

- [ ] WAR-01 Model the interior as an envelope-relative element list plus a zone tree (`id,parent_id,x,z,w,h,level,name,active,split_axis`). Only active leaves are bays.
- [ ] WAR-02 Implement `ensureZones` (full-height dividers → root zones, `l=cut+t` for zones after the first) and the wizard's `step=iw/n`, `x=i·step-t/2` placement.
- [ ] WAR-03 Split rules: divider must span the full zone height, each side ≥80 mm; shelf must span the full width, each side ≥60 mm; N-way split `avail=size-(n-1)t`, custom CSV sum ±1.5.
- [ ] WAR-04 Generate locked boundary dividers/shelves from child zones and delete them on merge; keep contents by default.
- [ ] WAR-05 Dragging a divider resizes both neighbour zones (min 80) and re-fits shelves to the full zone width.
- [ ] WAR-06 Port `generate_layout` formulas exactly: setback/clearance clamps, shelf side clearance, 2 mm drawer-front reveals, drawer box from runner/inset/back clearance, `bz=base+18`, `bh=max(min(side_h,fh-24),50)`.
- [ ] WAR-07 Drawer height distribution: custom CSV only if count matches and it fits; otherwise `max((h-gap(n-1))/n, 60)`.
- [ ] WAR-08 Decide the drawer-box joinery (the back currently overlaps the sides, and the sides overlap the bottom) before producing a real cut list.
- [ ] WAR-09 Carcass wizard: sides full height, bottom/top between the sides, back `t..H-t` inset; clamp ranges W 400–6000, H 700–4000, D 300–1200, t 8–40.
- [ ] WAR-10 Hinged doors: `dw=(W-2side-center(n-1))/n`, alternate opening sides. Fix the Ruby clamp that turns 1 door into 2.
- [ ] WAR-11 Sliding: two leaves `(W-2side+center)/2`, overlap = center gap, on tracks y=-18/-30, rails 12 mm top and bottom. Enforce exactly 2 leaves.
- [ ] WAR-12 Glass doors: 50×22 aluminium stiles/rails plus a 3 mm pane at mid-depth. Fix the non-interpolated `WD2-GLASS-L-#{i+1}` code bug and the "25 mm" error text.
- [ ] WAR-13 Feet patterns 4/6/8 with `inset=max(inset,Ø)` and the size validation; plinth 18 mm at y=-18 under the front.
- [ ] WAR-14 Fillers: outside / inside / flush_carcass / flush_fronts. Make the envelope shrink for all internal modes and implement the flush-fronts Y offset (both are currently missing).
- [ ] WAR-15 Material profile with 14 keys and body fallback; per-drawer front material override; stored per wardrobe.
- [ ] WAR-16 Scan existing models: role tags first, then name regex, then geometric heuristics (thresholds in §1.3). Prefer `last_layout_json` when present.
- [ ] WAR-17 CAD: editable clear-gap chains per bay, shelf W / divider H and X labels, overall W/H/D edit that scales elements proportionally, bay chains.
- [ ] WAR-18 Dual view (facade + interior), lightweight 3D orbit, and an HTML/PDF report with zone and element tables.
- [ ] WAR-19 Draft JSON schema `AJ_WARDROBE_DRAFT` v1 with its validation limits (≤5 MB, ≤3000 elements, ≤200 zones).
- [ ] WAR-20 BOM rows for every generated part (sorted L/W/T, nestable except hardware). The wardrobe BOM must be authoritative over the template BOM.
- [ ] CRN-01 Data-driven family catalogue (kind/side/layout/installation/source) plus template JSON with ΔW/ΔH/ΔD coefficients per part dimension.
- [ ] CRN-02 Blind zone equation `W = outer + door + gap + post + blind` (±1 mm) with mins 50/10/50 and gaps 0–20; left and right anchor formulas.
- [ ] CRN-03 Apply scopes blind / door / post / total / zones as in-place X resizes that keep part identity; full rebuild only for family/installation/H/D/t changes.
- [ ] CRN-04 Carcass width resize: move SideRight; stretch only spans ≥ max(0.28·W, 80) and keep margins.
- [ ] CRN-05 Base corners use two top traverses (depth clamp 60–min(D/2-5,160)) instead of a full top; wall corners keep tops and drop the plinth.
- [ ] CRN-06 CornerPost90 outside the front of the main post (x locked to the post end, y = post.min_y - offset - len).
- [ ] CRN-07 Return/link panel at `x=left?door+post-t:blind`, `z=18`, height ≤ H-36; link families include a 120×18 strip.
- [ ] CRN-08 Extra shelves copy template shelf footprints (two segments for L/fold) at `(i+1)·H/count`.
- [ ] CRN-09 Native under-stairs families: slope (trapezoid top/back/fronts) and step (tops + risers), shelves kept below the low height.
- [ ] CRN-10 Corner hardware presets appear only as BOM rows with min-width hints; add validation against min_width.
- [ ] STR-01 Slope line `z=a·x+b` in each cabinet's local frame, from H1/H2 + high side + clearance, or from 2 picked points / an edge (clearance in world Z).
- [ ] STR-02 One reference envelope across all selected cabinets so a run gets one continuous slope; validate angle between 0.1° and 89°.
- [ ] STR-03 Front/back panels: half-plane polygon clip; drop parts under 1 mm²; classify TRIANGLE / TRAPEZOID / RECT / POLYGON.
- [ ] STR-04 Top panels become a sloped strip with underside offset `t·√(1+a²)` and square X ends.
- [ ] STR-05 Sides/dividers follow the underside of the overlapping top strip (bevel / compound); shelves and bottom are shortened or removed.
- [ ] STR-06 Keep the original definition for reset/re-edit; re-edit always starts from the source.
- [ ] STR-07 Write per-part production metadata (angle from horizontal and from 90°, left/right heights, sloped edge length, normalised polygon) and the A4 angle-cut report.
- [ ] STR-08 BOM overlay: replace changed codes, remove removed codes, append replacements.
- [ ] DOR-01 Front discovery by role `Front`: width = larger horizontal extent, thickness = smaller; key = code or PID.
- [ ] DOR-02 Door split vertical/horizontal 1–6, gap 0–20, manual CSV where the last piece absorbs the remainder; error on overflow.
- [ ] DOR-03 Offsets W/Z, inset toward the cabinet centre, opening pair/left/right/fixed, hinge count (0 = auto) stored.
- [ ] DOR-04 Convert a front to 1–12 drawers: full-width fronts, box `W-2·runner`, `bh=max(min(side_h,fh-24),50)`, auto depth `extent-box_inset-35`.
- [ ] DOR-05 Hide the source front and snapshot it; per-front OFF and global RESET; BOM drops replaced fronts.
- [ ] DOR-06 Front Editor: width/height, anchor X/Z, inset 0–100, per-corner round/chamfer/square with value ≤ min(w,h)/2-0.1 and arc segments clamp(ceil(r/8),4,18).
- [ ] DOR-07 CNC frame-and-panel catalogue (201 models): frames [inset, rail, depth], splits [axis, ratio, rail, depth], panel pocket (rect/arch/cathedral), motifs; depth limits 0.28T / 0.48T.
- [ ] DOR-08 Glass/aluminium fronts as separate frame + pane parts (pane non-nestable) that animate with their door.
- [ ] PRT-01 Custom parts overlay (≤80) with role list and presets (left/right side, shelf, centre divider, back, blind filler 100 mm).
- [ ] PRT-02 Custom parts take material/decor from the role profile and default edge banding (front 1 mm, sides 0.4 mm); codes CP-001…
- [ ] PRT-03 Additive BOM merge for custom parts; never rebuild the base cabinet.
- [ ] PRT-04 Personal component library folder (Documents\AJ Cabinet Studio\Komponentat e mia): create folder, save cabinet as file, open, register with the finder.
- [ ] PRT-05 Overlay precedence for production rows: under-stairs → custom → wardrobe → door → corner (under-stairs native) → corner.
- [ ] PRT-06 Every editor makes shared definitions unique, wraps each apply in a single undo, and returns `{ok,message,pid,bootstrap}`.
