# Status P3: wardrobe system, under-stairs, corner families, part editing

Legend: ✅ done · ◐ partly done or adapted to PROFIN's parametric model · ✗ not done (or not my package)

## What was added
- `js/modules/partkit.js`: shared helpers, not registered. It has the part collector (`box`, a new `prism` primitive, hardware, legs, handles), per-part overrides, an extra-parts overlay, polygon clip, mirror and shift.
- `js/modules/wardrobe.js`: type `wardrobeX` "Wardrobe system (sections)". 14 presets (WXH/WXS/WXG/WXT/WXE/WXO), a "Wardrobe sections & zones" inspector and a shared "Extra parts" inspector.
- `js/modules/stairs.js`: type `stairs` "Under-stairs unit". 12 presets (STR sloped / STP stepped, L and R), new category "Under-stairs units", and a "Stair line" inspector.
- `js/modules/corners.js`: types `cornerBlindPro` and `cornerL2`. 58 presets: CP (post 90°), CK (link strip), WCB (wall blind), CT (L with 2 doors), WCL (wall L), WCF (wall L folding). Also a "Corner" inspector.
- Small core hooks:
  - `cabinet.js`: per-part size trim in both `box()` helpers, and per-part edge override in `cutList()`.
  - `viewer.js`: `slide` mover branch in `applyOpen()`, `prism` primitive in `primObject()`, outlines for prisms.
  - `drawings.js`: prisms are drawn by their bounds.
  - `panels.js`:
    - module actions (`data-mact` / `data-marg` call `REGISTRY.inspector[].actions[name](spec, arg, value)`);
    - type switch works for registered types;
    - the part inspector has trims X/Y/Z and edges L1/L2/W1/W2;
    - the material override merges instead of overwriting.
  - `main.js`: Alt-paint of a part merges the override.
- Verified with `node --check` and scratchpad tests (`test_p3.mjs`, `test2.mjs`):
  - all 84 P3 catalog items build with finite sizes, no zero-size boxes, valid movers and positive cut sizes;
  - P2 `machineUnitData` runs on all of them without errors;
  - the inspector HTML renders, and the actions work.
  - Not tested in a browser.

## Wardrobe (WAR)
- ◐ WAR-01: two-level tree: sections (vertical split by dividers) → zone stack per section (split by fixed shelves). No deeper nesting.
- ◐ WAR-02: sections come from a list. Fixed clear widths are kept and the rest is shared. Dividers are t thick. No free divider-to-zone conversion.
- ◐ WAR-03: min section 150 mm and min zone 100 mm; fixed sizes scale down when they overflow; the last size absorbs any remainder. No CSV ±1.5 check.
- ✅ WAR-04: fixed shelves between zones are generated automatically and disappear when a zone is removed. Other contents re-flow.
- ◐ WAR-05: no drag. Editing a width re-shares the flexible neighbours, and shelves always span the full section.
- ✅ WAR-06: front set-back / back clearance / side clearance clamps; 2 mm drawer-front reveals; box from runner 12.5 / inset / back clearance; `bh=max(min(sideH,fh-24),50)`; runner length picked from standard sizes.
- ✅ WAR-07: the `hs` height list is used only if the count matches and it fits; otherwise `max((h-gap(n-1))/n,60)`. `hs` has no inspector field.
- ✅ WAR-08: drawer-box joinery fixed. Sides are full depth; the base sits between the sides; front and back stand on the base. No overlaps.
- ✅ WAR-09: sides full height; bottom and top between the sides; back fitted t..H-t; clamps W 400–6000, H 700–4000, D 300–1200, t 8–40.
- ✅ WAR-10: "evenly spread" mode `dw=(W-2side-gap(n-1))/n` with alternating hinges, and a single door stays single. Also a per-section mode (auto 1/2 doors, hinge side per section).
- ✅ WAR-11: 2–4 sliding panels on two lanes with an overlap setting, top and bottom tracks, and a new `slide` mover (viewer supports it). Flush pulls; rollers and tracks go to the BOM.
- ✅ WAR-12: glass doors with 50×22 aluminium stiles/rails (role GlassFrame, metres in the BOM) and a 4 mm pane at mid-depth. Codes are interpolated; the size message gives the real minimum.
- ◐ WAR-13: legs on a grid (≤900 mm spacing → 4/6/8…) in any leg style, plus a recessed kickboard. No separate foot Ø/inset and no y=-18 plinth front.
- ◐ WAR-14: fillers L/R/top in two modes. "Outside" adds to the size; "inside" shrinks the carcass and sits flush with the fronts. No separate flush-carcass Y offset.
- ◐ WAR-15: material keys body/front/back/kick/drawer/drawerFront/shelf/divider/glass/frame, falling back to body/front; any part can also be overridden per part. Not the full 14 keys, and no per-drawer material.
- ✗ WAR-16: not needed. PROFIN units are parametric specs, so there is no scan of foreign geometry.
- ✗ WAR-17: no CAD dimension chains. The inspector shows clear width/height per section and zone as placeholders.
- ✗ WAR-18: no dual view or wardrobe PDF. The generic plan/elevation drawings show the unit.
- ✗ WAR-19: no separate draft JSON. The spec is saved inside the project.
- ✅ WAR-20: every board goes to the cut list and every fitting to the BOM; the build is the only source.

## Corners (CRN)
- ◐ CRN-01: two parametric types plus catalog presets. Kind, side, layout, installation and hardware live in the spec. No template coefficients are needed.
- ✅ CRN-02: `W = side + door + gap + post + blind`; mins blind 50 / post 10 / door 50; gaps 0–20. The left variant is a mirror. A live check line turns red when off by more than 1 mm.
- ◐ CRN-03: the scopes are fields. "Door (W follows)" is the door scope. Blind and post edits make the door adapt. Editing W makes the door absorb the change. Every rebuild is parametric and keeps the part codes.
- ◐ CRN-04: does not apply; all spans follow W parametrically.
- ✅ CRN-05: base corners use two top traverses (depth clamped 60–min(D/2-5,160)). Wall corners keep a full top and have no plinth.
- ✅ CRN-06: the 90° return post sits outside the front at the post's blind-side end, with length/thickness/offset clamps.
- ✅ CRN-07: the 120×18 link strip (t..H-t) sits behind the post. With drawers it becomes a full-depth runner support panel.
- ◐ CRN-08: L corners get shelf segments A+B at even heights. Blind corners get n shelves in the door zone.
- ✅ CRN-09: done in the `stairs` type (sloped and stepped).
- ✅ CRN-10: corner fittings appear only as BOM rows, with notes when the unit or door is narrower than the minimum.

## Under-stairs (STR)
- ✅ STR-01: the slope comes from end heights + high side, or from two stair points minus a clearance. Heights are taken at x=0 and x=W in local mm.
- ◐ STR-02: works on one unit, not one envelope across a selected run. Notes appear when the angle is below 0.1° or above 89°; the low end is clamped to ≥4t.
- ✅ STR-03: doors and back are clipped with Sutherland–Hodgman; parts under 1 mm² are dropped; shapes are TRIANGLE / TRAPEZOID / RECT / POLYGON.
- ✅ STR-04: the sloped top strip has its underside at `t·√(1+a²)` and vertical ends; its cut length is the sloped face.
- ✅ STR-05: sides and dividers are bevelled along the underside. Shelves stay below each compartment's lowest point. Step mode has step tops and risers.
- ◐ STR-06: not needed. The parametric spec is non-destructive and undo/edit always rebuilds from the source.
- ◐ STR-07: cut-list rows carry `shape`, `angle`, `note` (angle from horizontal / from square, edge heights, sloped edge length) and a normalised `polygon`. No A4 angle-cut report (that belongs with P2 reports).
- ✅ STR-08: not needed. The build outputs only the clipped parts.

## Doors & fronts (DOR)
Most of this is the fronts package (P1/core).
- ✗ DOR-01: not done.
- ◐ DOR-02: door count per section, or N even doors with gaps. No CSV door split.
- ◐ DOR-03: hinge side per section and pair alternation. No offsets or inset.
- ◐ DOR-04: the core "Fronts (bottom → top)" editor already turns fronts into drawers; the wardrobe has inner-drawer zones.
- ✗ DOR-05: not done.
- ✗ DOR-06: not done.
- ✗ DOR-07: not done.
- ✅ DOR-08: aluminium-frame glass doors are frame and pane parts on the door's mover, so they animate together; the pane is in the cut list as Glass.

## Custom parts (PRT)
- ◐ PRT-01: `spec.extraParts` overlay with presets (shelf, centre divider, left/right side, back, blind filler 100, free panel) and an x/z/dx/dy/dz editor. It works only on the P3 types; core types would need a build hook.
- ◐ PRT-02: material comes from the role (body/back/front) and edges from the role defaults; codes are XP-001…
- ✅ PRT-03: additive: rows are appended to the unit's cut list.
- ✅ Per-part edits, for core types (`box()` / `cutList()` hook) and P3 types:
  - `overrides[code] = { mat, dx, dy, dz, edges: {L1,L2,W1,W2} }`;
  - edited in "Edit parts" (double-click a part);
  - not applied to `REGISTRY.cabinetTypes` built by other modules unless they use `partkit`.
- ✗ PRT-04: not in P3.
- ◐ PRT-05: not needed; there is one parametric source per unit, so no overlay precedence.
- ◐ PRT-06: every edit is one undo step (`model.op`), and the core inspector already has "Make unique".

## Known limits
- Part labels are numbered (for example "Shelf 2.2.1"), so they are not translated to Albanian. Fixed strings and catalog names are.
- The new `prism` primitive is ignored by `cabinet.js` `bounds()` (P3 builders compute their own bbox) and by `production/machining.js`: no machining ops for angled parts.
- Rotated shoe shelves (`pos`/`rotX`) are placed in machining by their unrotated box.
- The folding L pair animates as two independent doors.
