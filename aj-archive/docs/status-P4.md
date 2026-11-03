# Status P4 — other modules (doc 06) in PROFIN Studio

✅ in PROFIN · ◐ partial · ✗ not done. Paths are relative to `profin-studio/js/`.

New files: `modules/floor-pattern.js` (pure pattern maths), `modules/floors.js`, `modules/decor.js`, `modules/radius.js`,
`modules/worktop-pro.js`, `modules/project.js`. Small hooks: `core/textures.js` ('pat:' texture provider via
`REGISTRY.textures`), `core/room.js` (`ROOM_HOOKS.floor/extras`), `core/accessories.js` (`WORKTOP_EXT.build`),
`main.js` (`REGISTRY.onStart`, `REGISTRY.projectTitle`, W key delegates mixed rotations to L/U worktops),
`ui/panels.js` (unknown def kinds no longer fall into the accessory inspector; `sel` passed to kind sections).

## Suite launcher
- ✅ SUITE-07 One app shell hosts every module (registry + Tools menu), no per-module toolbars.
- ◐ SUITE-01 Tools › All tools… (`modules/project.js` launcher): grouped, searchable, filter chips; no per-module load status.
- ◐ SUITE-02 Launcher groups in a fixed order (Kitchen, Room, Design, Production, Project, Tools) — PROFIN names, not the old module list.
- ✗ SUITE-03 Module failures are not isolated (`modules/index.js` uses static imports).
- ✗ SUITE-04 Icon themes not ported (PROFIN has light/dark UI themes only).
- ✗ SUITE-05 No global activity/progress bar (status line, toasts and the render progress bar exist).
- ✗ SUITE-06 No licensing in PROFIN.

## Click Change
- ✅ CC-01 Quick swap cycles `(i+1) % n` per family, a new object starts at 0 (`main.js` quickSwap/setVariant).
- ✅ CC-02 Swap keeps the instance transform; with nothing selected it starts placement (`main.js`).
- ✅ CC-03 Missing .skp assets replaced by procedural families (`core/accessories.js` FAMILIES).

## Floor Studio (`modules/floors.js`, `modules/floor-pattern.js`, Tools › Floor Studio…, Reports › Floor)
- ◐ FLR-01 Room polygon = closed loop of walls (room faces), pattern aligned to the longest wall; no free faces, holes or 4-point tool.
- ◐ FLR-02 11 patterns (random/½/⅓/aligned planks, grid, brick, diagonal, herringbone, double herringbone, chevron with mitred parallelograms + joint, Versailles) with correct lattices and rotated lattice; hexagon, basket, pinwheel, modular, checkerboard… not ported.
- ✅ FLR-03 Each piece is clipped once against the whole room polygon (one area per cut piece) for the quantities.
- ◐ FLR-04 0.9995 full-piece threshold kept; enumeration limit 20 000 pieces with a proxy (typical-waste) fallback; floor is a texture, so no 5000/1200 geometry limits.
- ✅ FLR-05 Auto waste, max with manual, boxes ceil, purchased, m²/box/piece pricing, labour on net — `layoutStats`.
- ✅ FLR-06 “Optimise start”: 5 start offsets ranked by waste then largest smallest cut, top 3 with “Use”.
- ◐ FLR-07 One procedural, true-scale texture per pattern pinned to the room with a uv matrix (each plank/tile shaded individually); no per-piece photo textures.
- ✅ FLR-08 Expansion gap applied as an inward offset in the stats; smallest-cut warning against “Smallest cut allowed”.
- ◐ FLR-09 Skirting along every wall: 5 profiles (flat, bevel, round, stepped, classic), outside corners closed, door gaps, lm/stock lengths/corners/end caps in the report; no side A/B, wall/rise offsets or path tool.
- ✗ FLR-10 Preset library not migrated (10 new floor finishes + size presets per pattern).
- ◐ FLR-11 Report tab (stats, cut list, cost, skirting) and live plan preview; parameters persist in `room.floorPattern` / `room.skirting`; no standalone HTML file.

## Wall Decor (`modules/decor.js`, Tools › Wall Decor…, Reports › Wall decor)
- ✅ DEC-01 Area on a wall (x along the wall, z up, decor in front); slat count/pitch/centring as before.
- ✅ DEC-02 “Fill — trim the last” really trims; openings are cut out (10 mm clearance) and subtracted from the area.
- ◐ DEC-03 Real half-round flutes, vertical/horizontal direction, boiserie margins; free angles, decorative patterns and perforations not modelled.
- ✅ DEC-04 Numeric inputs; a gap of 0 stays 0.
- ◐ DEC-05 CSV with the old header and a waste-adjusted quantity report; the 160-entry library is replaced by 6 parametric types (slats, battens, fluted, 3D tiles, boiserie, paint/wallpaper).

## Radius (`modules/radius.js`, Add › Radius units, inspector section “Radius”)
- ✅ RAD-01 Rounded-corner panel type: any/all corners, max r = min(w,h)/2, up to 48 segments per 90°.
- ✅ RAD-02 Radius end units (base/wall/tall): curved front = straight + πr/2, top/bottom/shelves/kick follow the curve; developed length + radius in the cut list.
- ✅ RAD-03 Side stops 4 mm after the end of the curve.
- ◐ RAD-04 Radius units use full tops (no rails to bend); the kickboard is a concentric curve.
- ◐ RAD-05 “Bent side, square door” variant with optional return; part packages (side only / side+tb / +shelves) not offered.
- ✗ RAD-06 No detection on arbitrary existing geometry — radius units are built parametrically instead.
- ✅ RAD-07 Left versions by mirroring (no self-crossing); the gap is a fixed 4 mm, no misleading field.
- ✗ RAD-08 No dedicated A3/A4 shop drawing (cut-list notes + standard plan/elevation drawings).

## Sink module
- ✅ SNK-01 Decision: procedural sink/hob families stay; the auto cut-out is ported (`modules/worktop-pro.js`).
- ✗ SNK-02 No sink library folder / thumbnails.
- ✗ SNK-03 No dimension editor with keep-ratio scaling.
- ◐ SNK-04 Cut-out = sink/hob footprint inset 20/15 mm (the old rim-bounds rule), radius 10/3 mm; no marker/inner-loop detection.
- ◐ SNK-05 Surface placement with R to turn; no automatic orientation to the nearest front.
- ✅ SNK-06 Real through-hole in the worktop (boxes around it), updated automatically when sinks/hobs move, listed in the cut list and report.

## Architect (already in PROFIN)
- ✅ ARC-01 Wall tool: chained walls, thickness to the left + Flip side, exact length typed in Measurements, endpoint snap (150 mm) (`view/viewer.js`).
- ✅ ARC-02 Walls store the room-face line a→b + thickness; openings reference their wall (`core/room.js`).
- ◐ ARC-03 Walls rebuilt in pieces around openings; openings clamped to the wall, no explicit overlap check.
- ◐ ARC-04 Procedural window/door frames sized to the opening; no external model fitting.
- ✅ ARC-05 Floor/ceiling automatic; floor now clipped to the closed room polygon (`modules/floors.js`); room templates in `modules/room-templates.js`.
- ✅ ARC-06 Separate window/door defaults (`OPENING_TYPES`); openings linked to walls and editable in the inspector.

## Wall Layout (`modules/project.js`, Tools › Wall layout…)
- ✅ WL-01 Frame from the wall's own a→b direction (diagonal walls correct).
- ✅ WL-02 Items in front of the wall within the scan depth (openings excluded), clipped to the wall, sorted by position.
- ✅ WL-03 Gap sweep with the band rule, used/free, warning under the smallest filler, overlaps with a depth check, clearances.
- ✅ WL-04 Align left/centre/right/floor/ceiling/after the last with snap gap; distribute flush to both ends.
- ✅ WL-05 Filler suggestions from the 14 standard widths (single ±1, pair ±10, max 3) + one-click filler panel for small gaps.
- ◐ WL-06 Elevation SVG and persisted settings; no live viewport dimensions.

## Worktop (`modules/worktop-pro.js`, Tools › Worktop PRO…, W key, Reports › Worktops)
- ◐ WT-01 PROFIN worktop boards with their thickness instead of the old presets/clamps.
- ◐ WT-02 Worktops come from the units (W / Worktop PRO); front profiles incl. rounded top edge; no 2-point drawing tool.
- ◐ WT-03 Free rectangular boards via the Board tool; no 4-point slab.
- ✅ WT-04 Unit-driven runs, overhangs, L/U corners with mitre (seam drawn) or butt joints, sink/hob cut-outs, back notches, edge profiles, upstands, splashbacks, report.

## Component Controller (already in PROFIN, inspector “Move & arrange”)
- ✅ CTL-01 Selection-driven inspector section for one or many items.
- ✅ CTL-02 Step move (default 10 mm) on world axes, 90° rotation (about the selection centre).
- ◐ CTL-03 8 align modes (no centre-Z), snap to neighbour; no oriented-frame chain.
- ✗ CTL-04 No parallelize.
- ◐ CTL-05 Chain copy left/right/up with gap; no AUTO chain or front/back/down.
- ✅ CTL-06 Make group (G); every action is one undo step.

## Project & Offer (`modules/project.js`, Tools › Project, client & offer…, Reports › Offer, Tools › Print offer…)
- ◐ OFR-01 Project/client/offer saved in the project file, company details in the browser; no CRM store, products, payments or backups.
- ◐ OFR-02 PRJ-yyyy-nnnnn and OF-yyyy-nnnn as yearly max + 1; no payment-slip numbers.
- ✅ OFR-03 Line discount, global discount, VAT, advance, balance with the same rounding and clamps.
- ✅ OFR-04 Printed global discount amount, thousands separators, currency on every amount.
- ◐ OFR-05 A4 offer (header, client, project, lines, totals, design image, terms, signatures); no ledger or payment slip.
- ◐ OFR-06 Offer embeds the current view; project title printed on drawings; no project list / file linking.
- ✅ OFR-07 Offer lines from the model: furniture (quote rates), floor m², laying, skirting m, wall decor m², worktop cut-outs and joints, plus extra lines.
- ✗ OFR-08 Not applicable (no separate database records to cascade).
