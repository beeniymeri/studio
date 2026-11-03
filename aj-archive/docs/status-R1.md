# Status R1 — cabinet engine, fronts, corners and doors (round 3)

Changed: `js/core/cabinet.js`, `js/core/contours.js`, `js/modules/partkit.js`, `js/modules/corners.js`, `js/modules/door-tools.js`, `js/modules/drawer-editor.js`, `js/modules/front-styles.js`, `js/modules/cabinet-tools.js`; small local edits in `js/view/viewer.js` (follower movers, contour axis `z`), `js/ui/panels.js` (part inspector: cut size / grain / note; handle finish "Same as fronts"; shelves max 20) and `js/core/materials.js` (4 channel finishes).

Notes for the other teams:
- Front parts now carry machining data in the cut list row `ops` (array, also `part.opsByCode[code]` when the members of a grouped row differ, e.g. mirrored doors — use `part.opsByCode?.[code] ?? part.ops`):
  - `{ type: 'HANDLE_DRILL', handle, style, spacing, face: 'outer'|'inner', dia, through, depth?, holes: [[x, z], …] }`
  - `{ type: 'HANDLE_POCKET', handle, face: 'outer', x, z, w, h, depth }` (recessed pulls)
  - `{ type: 'HINGE_SYSTEM', hinge, side, count, top, bottom, dia, edge, depth, face: 'inner', holes: [[x, z], …] }`
  - x / z are mm from the part's bottom-left corner seen from the room. Hinge cup prims also carry `hinge` (code).
- Per-front hardware: `spec.frontHw[code] = { open: left|right|fixed, hinge, count, top, bottom, runner }`. A fixed door has no mover and no hinges.
- Movers may have `follow: <parent mover id>`; the angle is then relative to the parent (bi-fold lift, folding corner doors). Lower HF flap: `{ type: 'flap', follow, fold: true }`.
- Channel profiles are one box per channel (`CH-…-W`, `CHV-<row>-W`) with a thin-wall `contour` (axis `x` horizontal, axis `z` = XY polygon extruded up Z for vertical). The box is the envelope, as before.
- New exports in cabinet.js: `leafSpans`, `hingeCount`, `hingeZ`, `fillers`, `scaleToCut`, `groupParts`, `FRIDGE_VCH`; the build kit for registered types now also has `scaleToCut` and `fillers` (partkit `K.fillers()`).
- R2: `wardrobe.js` flush pull uses `S.handle.finish` directly; `'FRONT'` there should map to `S.mat.front`.

| ID | Status | Note |
|---|---|---|
| CAB-002 | n/a | Index files, template cache and virtual source paths are loader mechanics of the old template library; PROFIN generates its catalogue in memory (now 1,840 items incl. 16 new handleless blind corners) and every unit is parametric at any size. |
| CAB-006 | ✅ | Box prims with code / role / sorted cut size / edges; the cut row now also carries `grain` and a part `note` from the part override. Face ids are SketchUp-internal (n/a). cabinet.js `cutList`. |
| CAB-008 | ✅ | Part override `L` / `W` / `T`: the box is scaled from its min corner to the target cut size and a cut blank follows (`scaleToCut`, also in partkit units); plus mat, trims, edges, grain, note, extra `ops`. Part inspector fields "Cut length / Cut width / Thickness / Grain / Note in the cut list" (panels.js). |
| CAB-014 | ✅ | Shelf count clamped 0…20 (inspector max 20), real inner width with 1 mm clearance, 10 mm back clearance, equal pitch; per-shelf overrides by code. PROFIN codes SHELF-n (old codes are not reused). |
| CAB-015 | ✅ | Legs: margins clamp(10 % W, 45, 90) / clamp(12 % D, 55, 90), 4 or 6 (W > 1000) or a set count 4/6/8 (`legCount`), note above 300 mm. Leg styles stay PROFIN's. "Legs, kickboard & hinges" section (cabinet-tools.js). |
| CAB-016 | ✅ | Kickboard only with legs; setback (`kickSetback`, default 50), thickness 3…40 (`kickT`, default 16), height ≤ leg height (`kickH`). Defaults kept so BOMs do not shift; the old 60 / 18 is two fields away. |
| CAB-017 | ✅ | Generic fillers on every built-in unit and the corner families: `spec.filler = { l, r, top, t, ret, floor, mat }` → FILL-L / FILL-R / FILL-T (+ returns FILL-LR / FILL-RR) in the cut list (role EndPanel, 4 edges). Placed beyond end panels and an outside channel profile (the old outer-edge rule). "Fillers" section. |
| CAB-020 | ✅ | `HANDLE_DRILL` / `HANDLE_POCKET` ops on the front part (shape above), per handle style: bars / cup = 2 holes at the drill spacing, knob / T-bar = 1, edge / tab = 2 pilots on the inner face, recessed = pocket. |
| CAB-021 | ✅ | `hingeRule: 'classic'` gives the old ≤ 900 / 1500 / 2200 thresholds; the standard rule stays the default so BOMs do not shift; a door's own count wins (CAB-058). `hingeCount()` in cabinet.js. |
| CAB-024 | ✅ | Lift fitting placeholders on both sides for every lift-up (HF: 42 × clamp(0.28 D, 75, 125) × clamp(0.22 H, 90, 190) at min(max(0.56 H, 160), H − mh − 35); others at the flap top) and bi-fold links at the knee (3 at 0.18/0.50/0.82 W when W ≥ 700, else 2 at 0.28/0.72 W) that travel with the lower front. Visual only, not cut. |
| CAB-025 | ✅ | HF pair = zones `fold: 'lower' / 'upper'` with a two-front fitting: the lower front follows the upper one (`follow`), one fitting in the BOM, the handle only on the lower front. |
| CAB-035 | ✅ | 14 channel families with real thin-wall sections (wall 1.5, mini 1.4, wide 1.8; inner radius per family), vertical U section, fridge external profile 48.3 × 36.5; finishes aluminium, black, anthracite, white, champagne, gold + "Same as fronts". |
| CAB-040 | ✅ | Each channel is one extruded thin-wall section (top C: top flange, back web, lower lip, retaining return; mid C with both returns; top L; double L) — `channelSection()` in contours.js, rendered via `contour`. Machining, profile bars and BOM read the same envelope as before. |
| CAB-041 | ✅ | Fridge housings: the vertical channel profile sits outside the carcass side (`handleless.vMount` auto / inside / outside), the door keeps its full width, end panels and fillers move out by the profile; side select mirrors it. "Vertical channel mounting" in Channels & fittings. |
| CAB-050 | ✅ | Automatic edges by role (fronts / end panels / fillers all round, carcass + shelves front edge, backs none); "Automatic edges" per unit and Tools › "Automatic edge banding on every unit" remove part edge overrides. |
| CAB-051 | ✅ | Batch edge editor "Edge banding per part" (cabinet-tools.js): tick parts (or Fronts / Carcass / Shelves / Drawers / All), set L1 / L2 / W1 / W2 to keep / automatic / none / 0.4 / 1 / 2 mm, one undo step; stored as part overrides. |
| CAB-058 | ✅ | Per-front hardware in the Front editor: opening (as unit / left / right / fixed), hinge type, count (0 = auto), top / bottom hinge offsets, "Hinges to the whole row"; drawers pick their own runner. BOM rows per hinge type; HINGE_SYSTEM op on the door. |
| CAB2-004 | ✅ | Profiles are hardware (metres) and never board parts; one prim per channel (`…-W`), so the profile cutting list counts exactly one piece per channel. |
| CAB2-023 | ✅ | Follower movers in the viewer (viewer.js `template`: a mover with `follow` hangs in its parent's group, relative angle): HF lower front folds under the upper one; folding L-corner doors (cornerL, cornerL2 fold) — door B is carried by door A. Checked numerically with a stubbed scene (folded package without overlap). |
| CAB2-024 | ✅ | Hinge side order: per-front setting → vertical channel → pair split → unit hinge side → left. |
| CAB2-028 | ✅ | W1 did handle FRONT in the core builder; now also in partkit units (corners etc.), the folding L-corner and the core "Look" selector. |
| DOR-02 | ✅ | Doors per row 1–6 with leaf widths from a list ("Door widths" in the stack editor, `zone.widths`): the last door takes the rest, fewer values share it, a list that does not fit is refused with a message (`leafSpans`). Horizontal splits are stack rows. |
| DOR-03 | ✅ | Per front: shift X / Z (`ox`, `oz`), set into the carcass (inset), opening pair / left / right / fixed, hinge count and offsets (CAB-058). |
| CRN-01 | ✅ | Data-driven families (kind, side, layout, installation, handle or handleless source) — new handleless blind corners 900/1000 × L/R × door / 2 drawers + door in anthracite or black (top channel, notched sides, set-back traverse). The ΔW/ΔH/ΔD template coefficients are not needed (parametric). |
| CRN-03 | ✅ | Scopes as fields: door (W follows), blind / post / gap (door adapts), total W (door absorbs); added front side gap, front setback and blind panel offset. Rebuilds keep part codes. |
| CRN-08 | ✅ | Corner shelves 0–12 with a shelf depth field (default D − 10); L / folding corners get segment pairs A + B, blind corners shelves per door zone. |
| PRT-05 | n/a | Overlay precedence only existed because several editors wrote rows over one template; PROFIN has one parametric source per unit. |
| PRT-06 | n/a | Every editor apply is one undo step (`model.op`); shared definitions are kept on purpose (edit one = all copies, like components) and the inspector offers Make unique; the `{ok, message, …}` reply was the old dialog bridge. |
| UI-13 | ✅ | Per-side edging with keep semantics and draft-then-apply (one rebuild) — see CAB-051. |

Verification: `node --check` on every touched file; `node test2.mjs` → 1,840 items, 0 bad; regression snapshot of every catalogue item before / after: 15 changed, all intended (12 HF units lose the handle on the upper front, 2 fridge housings get full-width doors) plus WM-1000-02 from another team's wardrobe change. Scratchpad tests `r1/eng.mjs` (HF movers + placeholders, sections, fridge profile, fillers, legs / kick, per-front hardware, widths, scaling, grain / note, handle ops for 6 styles, opsByCode, classic hinge rule, shelf clamp, corner follower), `r1/crn.mjs` (corner families incl. handleless), `r1/ui.mjs` (inspector HTML of 7 sections on 5 units, editor actions incl. refusals, batch edges), `r1/mach.mjs` (machining runs on the new geometry), `r1v/movers.mjs` (viewer mover nesting and fold kinematics with a stubbed THREE). Not checked in a browser.
