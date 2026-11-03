# Status — package P1 (data, catalogue breadth, handles, fronts)

Legend: ✅ done · ◐ partial · ✗ not done (reason). "pre-existing" = already in PROFIN before P1.
Items owned by other packages (production/CNC/reports = P2, wardrobe/stairs/corner = P3) are marked ✗ with the owner.

## What P1 added

- `js/data/hardware.js` — 95 hinges, 121 drawer systems, 131 mechanisms (`MECHANISMS`, `MECH_GROUPS`; `LIFTS` = lift/flap
  subset, 34). All have manufacturer, family and kind fields, plus dimensions where the manufacturer publishes them.
  Family-level presets have `verify: true` ("verify dimensions with the manufacturer"). Handles grew to 56 (every old style
  and size). Also added: `hardwareByCode`, `runnerLength` (nominal runner length from the inner depth).
- `js/data/fronts.js` — 17 front styles (slab, 3 shaker variants, 2 raised panel, 2 routed frame line, vertical/horizontal
  V-groove, fluted, reeded, shaker with grooved panel, frame + glass, aluminium frame + glass, 5-piece frame & panel, J-pull)
  and a parameter set (frame, recess, bevel, groove width/depth/spacing/direction, lip, panel thickness, drawer fronts,
  glazing mode/width/finish).
- `js/core/cabinet.js`:
  - `frontStyle` / `frontParams` spec fields and the style generator.
  - One-piece styles are a single cut-list part (`cut` blank + CNC note). Visual relief prims are `noCut`. A 5-piece door
    lists its stiles, rails and panel.
  - Glazed doors: board frame, aluminium frame (metres in the BOM) or frameless glass.
  - 14 handleless channel families (section h × d, radius, C/L shape), channel finish "same as fronts", a channel between
    every row, and a vertical channel on tall/wardrobe doors.
  - Flap `lift` and `fold` fields per zone: an AVENTOS HF bi-fold pair is counted as one set.
  - Extra fittings `spec.mechanisms[]` go into the BOM and are checked against min/max W/H/D.
  - Coffee-machine and warming-drawer appliance zones; `open` zone niche; `runner: false` zones; NL in the runner BOM line.
- `js/modules/catalog-series.js` — 1,535 generated items in 21 new categories (details under CAB-002).
- `js/modules/front-styles.js` — two inspector sections ("Front style", "Channels & fittings") and two commands
  (reset style params, add fitting). Albanian translations for every new string and every generated item name.
- `js/core/catalog.js` — Quick swap `frontStyle`; the handleless swap now cycles through all channel families.
  `js/ui/thumbs.js` — thumbnails show the style (frame line, grooves, J-pull lip), glazing and open niches.

## Doc 01 checklist (CAB-001 … CAB-062)

| ID | Status | Note |
|---|---|---|
| CAB-001 | ✅ | Pre-existing: PROFIN uses the same axes and mm. |
| CAB-002 | ◐ | Breadth is re-created as generated series instead of loading the old indexes and templates. 21 new categories: base, wall, tall, sink, appliance housings, island, open, framed/alu/frameless glass wall, glass top/bottom, display cabinets, wardrobe, bathroom, TV/sideboard, shoe, laundry, office, functional, lift-up, handleless base/wall/tall. No template cache. |
| CAB-003 | ✗ | Template JSON loader not ported. Units are parametric (`build(spec)`). |
| CAB-004 | ✗ | Vertex stretch is not needed: geometry is parametric. |
| CAB-005 | ✗ | Cut-size interpolation is not needed: parametric cut list. |
| CAB-006 | ◐ | Pre-existing box prims with code/role/sorted cut dims. P1 added the `cut` blank override, `noCut`, `noEdge` and a part `note`. |
| CAB-007 | ✗ | Industrial material classification belongs to the P2 materials/production package. |
| CAB-008 | ◐ | Pre-existing material override per part code. Front relief inherits the front's override. No L/W/T scaling. |
| CAB-009 | ✗ | Not applicable: specs are persisted whole. |
| CAB-010 | ✅ | Pre-existing: editing the definition rebuilds it in place. |
| CAB-011 | ◐ | Pre-existing `t` / `ft` / `bt` fields. The outer-size-locked rule is not verified against the old engine. |
| CAB-012 | ✗ | No anchor-based thickness engine for handleless channels. |
| CAB-013 | ◐ | Pre-existing groove back (inset/depth). No BACK_GROOVE ops. |
| CAB-014 | ◐ | Pre-existing shelf count with an equal pitch. No 0–20 clamp or old codes. |
| CAB-015 | ◐ | Pre-existing legs (4 or 6 when W > 1000). Different leg styles and margins. |
| CAB-016 | ◐ | Pre-existing kickboard. The setback differs. |
| CAB-017 | ✗ | Fillers: not in P1. |
| CAB-018 | ✅ | Handle library now covers every old style and size (round/square bar, T-bar, round/square knob, cup, edge, bow, recessed, tab), with PROFIN codes and finishes. |
| CAB-019 | ◐ | Pre-existing auto orientation/position and per-style geometry. J-pull and vertical-channel fronts suppress handles. |
| CAB-020 | ◐ | BOM row exists. `cc` (drill spacing) is on every handle. No HANDLE_DRILL op in the cut list (P2). |
| CAB-021 | ◐ | Pre-existing count by height (≤900: 2, ≤1600: 3, ≤2000: 4, else 5). The old thresholds were 1500/2200; left unchanged so BOMs do not shift. |
| CAB-022 | ◐ | Hinge presets carry cup Ø, cup depth, edge distance, screw spacing and a 100 mm offset. No hinge cup or plate geometry. |
| CAB-023 | ◐ | 121 drawer systems with NL, side height, load, clearances and deductions. NL is chosen from the inner depth. No runner placeholder geometry. |
| CAB-024 | ◐ | 131 mechanisms. Min/max W/H/D checked in the notes. HF bi-fold = two flap zones, counted as one set. No HF link placeholder geometry. |
| CAB-025 | ◐ | HF pairing via the zone `fold: 'lower' / 'upper'`. The viewer has no follower movers, so the two fronts swing independently. |
| CAB-026 | ✗ | Drawer stack editor: not in P1. Pre-existing zone editor only. |
| CAB-027 | ✗ | Handleless drawer editor: not in P1. |
| CAB-028 | ◐ | Drawer presets carry `kind` (metal box / wooden box / runner) and deductions. The box generator still uses one wooden-box rule. |
| CAB-029 | ✗ | Front resize/anchor/corner contour editor not ported. P1 covers decorative styles only. |
| CAB-030 | ✗ | Door-gap engine: pre-existing per-unit gaps only. |
| CAB-031 | ◐ | Fridge housings (2-door combi, 1-door, 3-door, 2068 variant) as catalogue layouts. No AUTO top-front stack rule. |
| CAB-032 | ◐ | Oven / microwave / oven + micro / + warming drawer / coffee towers at 2000/2100/2200. No column stack adjuster. |
| CAB-033 | ✅ | Pre-existing appliance zones; P1 added coffee machine and warming drawer. |
| CAB-034 | ✗ | Not applicable: handleless geometry is parametric. |
| CAB-035 | ◐ | 14 channel families (h × d, r, C/L), finishes = metals + "same as fronts". No full GOLA_TECH sections. |
| CAB-036 | ◐ | Top channel and mid channels (drawer rows, or every row). Not machined into the sides. |
| CAB-037 | ✗ | No notched side-panel contour. |
| CAB-038 | ✗ | No rail setback out of the notch. |
| CAB-039 | ◐ | Fronts leave the profile's visible gap (`gap` / `mid`) per family. Not the ±15 overlap rule. |
| CAB-040 | ◐ | Channel visual = web + lip (+ return for C). Section depth from the family. No thin-wall extrusion. |
| CAB-041 | ◐ | Vertical channel on tall/wardrobe doors (opening edge for one door, centre for a pair), BOM in metres. No fridge external profile or mirroring. |
| CAB-042 | ✗ | No vertical side-recess or width options. |
| CAB-043 | ✅ | Pre-existing: handleless off gives normal fronts. |
| CAB-044 | ✗ | Not applicable: parametric. |
| CAB-045 | ✗ | Reference SKP masters: not applicable. |
| CAB-046 | ✗ | Wardrobe masters: P3 (wardrobe). |
| CAB-047 | ✗ | Role material profile: P2. |
| CAB-048 | ✗ | Role materials: P2. |
| CAB-049 | ◐ | Channel finish "FRONT" follows the front material. Handle FRONT finish not added. |
| CAB-050 | ◐ | Pre-existing auto edges. 5-piece parts are flagged unbanded. |
| CAB-051 | ✗ | Edge editors: P2. |
| CAB-052 | ✗ | Panel labels / barcodes: P2. |
| CAB-053 | ✗ | Project record: not in P1. |
| CAB-054 | ✗ | Not in P1. |
| CAB-055 | ✅ | Pre-existing placement tools. |
| CAB-056 | ✅ | Pre-existing transforms / duplicate / arrange. |
| CAB-057 | ✅ | Pre-existing open/close and front tags. |
| CAB-058 | ◐ | Hinge / runner / lift / extra fittings per unit. No per-front hardware config. |
| CAB-059 | ✗ | Machine export profiles: P2. |
| CAB-060 | ✗ | Component Finder bridge: optional, not ported. |
| CAB-061 | ✗ | Material library: not in P1. |
| CAB-062 | ✗ | Nesting identity: P2. |

## Doc 02 checklist (CAB2-001 … CAB2-050)

| ID | Status | Note |
|---|---|---|
| CAB2-001 | ✗ | Nesting: P2. |
| CAB2-002 | ✗ | BOM overlays: P2/P3. |
| CAB2-003 | ✅ | Cut list L ≥ W, thickness by nominal. P1 blanks (`cut`) keep this order. |
| CAB2-004 | ◐ | Handleless profiles are hardware (metres) and never board parts. |
| CAB2-005 | ✗ | No vertical side recess. |
| CAB2-006 | ✗ | P2. |
| CAB2-007 | ✗ | P2. |
| CAB2-008 | ✗ | P2. |
| CAB2-009 | ✗ | P2. |
| CAB2-010 | ✗ | P2. |
| CAB2-011 | ✗ | Profile bar optimisation: P2. |
| CAB2-012 | ✗ | P2. |
| CAB2-013 | ✗ | P2. |
| CAB2-014 | ✗ | P2. |
| CAB2-015 | ◐ | The 201-model list was not copied. It is re-created as 17 parametric styles covering the families (classic, shaker, raised/panel, modern CNC line, grooves vertical/horizontal, fluted/reeded, combined, glass, 5-piece, J-pull). No arches, cathedral, diagonal, chevron or fan motifs. |
| CAB2-016 | ✅ | Web app: the known front rectangle is used directly. |
| CAB2-017 | ◐ | Adaptive pitch: groove count = round(span / spacing), evenly spread. Frame and bevel are clamped to the front size (≤ 30 %), depth ≤ thickness − 6. No arch pockets. |
| CAB2-018 | ✅ | Parametric: a style that does not fit falls back to a slab, so there is no partial state. |
| CAB2-019 | ✅ | Lossless: the style is a spec field. Removing it = slab. |
| CAB2-020 | ✅ | Relief uses the door's front material and its per-part override. |
| CAB2-021 | ◐ | One-piece styled fronts report sorted W/H blanks at the full front thickness. No resize editor. |
| CAB2-022 | ✗ | Drawer editors not in P1. |
| CAB2-023 | ◐ | Pre-existing movers. HF lower/upper flaps open independently (no followers). |
| CAB2-024 | ◐ | Pre-existing hinge side (unit setting, pairs split). |
| CAB2-025 | ✅ | Pre-existing selection → inspector. |
| CAB2-026 | ✗ | Material library: not in P1. |
| CAB2-027 | ✗ | Not in P1. |
| CAB2-028 | ◐ | Channel finish FRONT done. Handle FRONT not done. |
| CAB2-029 | ✅ | Pre-existing worktop/sink accessories. |
| CAB2-030 | ✗ | P2. |
| CAB2-031 | ✗ | P2. |
| CAB2-032 | ✗ | P2. |
| CAB2-033 | ✗ | P2 / viewer. |
| CAB2-034 | ✗ | P2. |
| CAB2-035 | ✗ | P2. |
| CAB2-036 | ✗ | P2. |
| CAB2-037 | ✗ | P2. |
| CAB2-038 | ✗ | P2. |
| CAB2-039 | ✗ | P2. |
| CAB2-040 | ✗ | P2. |
| CAB2-041 | ✗ | P2. |
| CAB2-042 | ✗ | P2. |
| CAB2-043 | ✗ | P2. |
| CAB2-044 | ✗ | Old project import: not in P1. |
| CAB2-045 | ✗ | Offers: P2. |
| CAB2-046 | ✗ | P2. |
| CAB2-047 | ✗ | Not applicable (browser storage). |
| CAB2-048 | ✅ | Nothing to port. |
| CAB2-049 | ✅ | UI strings are English with Albanian via `register.sq`. No old texts were copied. |
| CAB2-050 | ✗ | Reports: P2. |

## Known gaps / follow-ups

- Corner families (blind PRO, link strip, wall L corners) and corner mechanisms in the catalogue are left to P3. The
  fittings themselves (LeMans, MagicCorner, REVO…) are in `MECHANISMS` and can be added per unit.
- The viewer only knows door/flap/drawer movers. AVENTOS HL/HS/HF use the flap swing as an approximation.
- `js/ui/panels.js` (not in P1 scope) still lists only oven/microwave in the appliance picker. Coffee and warming-drawer
  zones come from the catalogue.
