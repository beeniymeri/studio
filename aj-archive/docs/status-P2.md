# Status P2 — CNC & production (PROFIN Studio)

Files: `js/production/barcode.js` (SHA-1 ids, Code-128B SVG), `js/production/machining.js` (tools, op catalog, machines,
recipes, generator, outline, validation, job), `js/production/exports.js` (DXF, ops CSV, job JSON, ISO G-code, saw
cut lists), `js/production/labels.js` (label sheet), `js/production/reports.js` (report tabs),
`js/modules/production.js` (registers 7 report tabs + 6 Tools commands, Albanian strings). One line added to
`js/modules/index.js`. No core files edited.

Verified in Node (no browser): every module passes `node --check`; a 13-unit test model (base, drawers with
handleless channels, wall + LED, tall, L-corner, group, wardrobes) builds 236 panels / 2618 holes and cuts with 0
validation errors; all 7 tabs render without `undefined`/`NaN`; every export writes (DXF per panel + combined, CSV,
JSON parses, G-code for router/GRBL, PTX, XML, CSVs, labels). SHA-1 checked against the "abc" test vector; Code-128
table checked (107 patterns, widths sum to 11 / 13). Browser UI (modals, downloads, label pop-up) still needs a manual check.

Legend: ✅ done · ◐ partial / adapted · ✗ not done

## Doc 03 — CNC studio

| ID | | Note |
|---|---|---|
| CNC-001 | ◐ | Typed ops (`OP-…` ids) per physical panel (prim code + unit position); regenerated from the design, not persisted. |
| CNC-002 | ✅ | TOP/BOTTOM/LEFT/RIGHT/FRONT/BACK, X = length, Y = width, origin lower-left of TOP. |
| CNC-003 | ✅ | Edge ops: x along the edge, y in the thickness (T/2). |
| CNC-004 | ◐ | U/V/T from the box (T = cut-list thickness axis); world→panel used for every mate. Rotated prims skipped with a note. |
| CNC-005 | ✅ | 42 op types as data (+ `DOWEL_FACE`), own English labels. |
| CNC-006 | ✅ | 42-tool library with starter recipes; `tool` (library) vs machine ATC slot kept apart. |
| CNC-007 | ◐ | AUTO tool as specified; face/position come from real geometry instead of name heuristics; no per-op manual override UI. |
| CNC-008 | ◐ | `OP-`/`CN-` ids, Part ID `PRT-<sha1>`, barcodes `PF-<sha1 10>-Cnn` (PROFIN prefixes). |
| CNC-009 | ✅ | Identity = unit position + prim code, so duplicate codes never collide. |
| CNC-010 | ✗ | No stored manual ops / revisions (all ops are generated). |
| CNC-011 | ✗ | Not applicable yet (no op editing). |
| CNC-012 | ◐ | System 32: start 64, pitch 32, 37 mm rails, interior face from geometry; rows limited to compartments with shelves (setting: full / off); through row on dividers with shelves both sides. No pair id. |
| CNC-013 | ✅ | Regeneration replaces everything (no stale ops). |
| CNC-014 | ✅ | Hinge side from the door's real pivot (mover); no carcass board behind → warning, no plate holes. |
| CNC-015 | ◐ | Cup Ø/depth/edge/offset from the hinge data (default 35 / 12.5 / 5 / 100 → centre 22.5); count uses the cabinet engine thresholds so cups = BOM hinges (audit warns otherwise). |
| CNC-016 | ✅ | Plates on the matching side/divider, 37 mm from the door-side edge, 2 holes 32 mm apart (configurable). |
| CNC-017 | ✅ | Cam housing + edge bore + bolt pilot share one `CN-` link id with roles. |
| CNC-018 | ✅ | Cam at B from the joint edge, edge bore at mid-thickness, pilot projected through the contact plane. |
| CNC-019 | ◐ | Contact = exact edge-to-face plane contact (no score); margin min(50, span/4); own count rule (2 per joint ≥ 250, +1 per 600 mm). |
| CNC-020 | ◐ | Deterministic ids; no mouse placement. |
| CNC-021 | ◐ | Geometry bounds block nothing but are flagged; edge ops on 2-face machines → warning. |
| CNC-022 | ✗ | No persistence, so no read-back. |
| CNC-023 | ✗ | No linked move. |
| CNC-024 | ✗ | No separate health audit (completeness is by construction). |
| CNC-025 | ✅ | 5 factory recipes (workshop B34, Häfele B34/B24, Hettich Twister/Rapid) flagged VERIFY_HARDWARE; no user presets. |
| CNC-026 | ◐ | Back groove derived from the real back/board intersection (width, depth, length, face); no LONG_EDGE params. |
| CNC-027 | ✅ | Handleless-channel notches change the outline (corner or edge bite), through, compression cutter. |
| CNC-028 | ✅ | `panelOutline()` feeds DXF, SVG, JSON and the G-code contour. |
| CNC-029 | ✗ | Front decor toolpaths (no front-model catalogue here). |
| CNC-030 | ✗ | — |
| CNC-031 | ◐ | "CNC settings" = auto-plan flags (connectors, shelf pins, hinge plates, handles, runners, notches, LED). |
| CNC-032 | ◐ | Feature family + process group on every op; no recipe macros. |
| CNC-033 | ◐ | 13 representative machine profiles as data (faces, formats, native formats, head, G-code dialect). |
| CNC-034 | ✗ | CAM catalogue not ported. |
| CNC-035 | ✅ | Native CIX/BPP/MPR/PGM/HOP/TPA/SBP listed, never generated. |
| CNC-036 | ✅ | R12 ASCII DXF, `<TYPE>_D<Ø>_Z<depth>_<FACE>` layers, sanitised ≤ 80. |
| CNC-037 | ◐ | Edge faces drawn as separate W×T / L×T sheets below the panel in the same DXF; no FACE_DXF_MAP. |
| CNC-038 | ✅ | 30-column operations CSV. |
| CNC-039 | ✅ | ISO G-code extended: tool change (T M6 or manual M0), S/F, setup 2 for the bottom face (Y mirrored, M0), multi-pass grooves, outer contour for notched panels; edge ops listed as comments. |
| CNC-040 | ◐ | Job JSON + barcode map (one line per panel copy); no folder package / manifest SHA-256 (no zip). |
| CNC-041 | ◐ | "Work order" tab replaces the missing setup sheet. |
| CNC-042 | ✗ | No test-piece export. |
| CNC-043 | ◐ | Head data (fixed banks + ATC) per machine; no editor. |
| CNC-044 | ✅ | Biesse-style 5+5 Ø5 banks, Ø15 single, horizontal Ø8 X/Y, ATC T01–T05. |
| CNC-045 | ✅ | Machine-unit routing with Ø ± 0.26 (shown per op). |
| CNC-046 … 053 | ✗ | Simulator, 3D views, 2D drag editor, mouse Minifix — not ported. |
| CNC-054 | ◐ | Bounds (0.01), depth ≤ T + 0.5 unless through, tool ≤ groove width. |
| CNC-055 | ◐ | 11 process groups; order changed so the outer contour runs last; no on/off UI. |
| CNC-056 | ✗ | Per-group process params. |
| CNC-057 | ✗ | Machine coordinate transform. |
| CNC-058 | ◐ | Validation errors listed in the Machining tab; exports are not blocked. |
| CNC-059 | ◐ | Cup count vs hardware-list check; connector completeness by construction. |
| CNC-060 … 063 | ✗ | Layer parser, post-processor learning lab, reference import, status ladder. |
| CNC-064 | ✗ | No separate simple/advanced CNC workspace. |
| CNC-065 | ✗ | No barcode scan. |
| CNC-066 | ◐ | Machine + options saved per browser (`profin-cnc`). |
| CNC-067 | ✅ | UI strings registered via `register.sq`. |
| CNC-068 | ✅ | Recipes, runner pattern and feeds marked "verify". |

## Doc 02 — exports & reports

| ID | | Note |
|---|---|---|
| CAB2-009 | ◐ | Positions are 1-based unit order; machining ops travel with each panel in the JSON/CSV. |
| CAB2-010 | ✅ | Edge banding tab: L-edges count length, W-edges width, by band × board decor, +10 %. |
| CAB2-011 | ✅ | Profile bars: first-fit decreasing, 3 mm kerf only between cuts, stock 2350/3900 (vertical 2350/2550). |
| CAB2-012 | ◐ | Own CSV layouts (ops, boards, barcode map, HOLZ-HER-/SCM-style); doc's Summary/Requirements/Nesting CSVs not added. |
| CAB2-013 | ✅ | Per-copy barcodes (`-C01…`) in JSON, labels and barcode map. |
| CAB2-014 | ◐ | Panel DXF (per panel / combined, `$INSUNITS` 4); nesting-layout DXF not part of P2. |
| CAB2-030 | ✅ | Packing: density table, +40/+40/stack + 20 + 2 mm, gross = net·1.06 + 0.4, PKG ids, categories. |
| CAB2-031 | ✅ | Assembly steps by role groups; connector counts from real machining (formula fallback). |
| CAB2-032 | ✗ | Shop drawing sheets (labels carry the Code-128 barcode). |
| CAB2-033 | ✗ | Exploded view. |
| CAB2-034 | ◐ | 13 machine profiles (not the 33 saw profiles). |
| CAB2-035 | ✅ | Cut Rite PTX-style (HEADER 1.06, JOBS, PARTS_REQ, BOARDS, MATERIALS 23 fields, CRLF) — compatible-style. |
| CAB2-036 | ✅ | Biesse-style OSI cut list XML (EdgingCode 1-4), no PROGRAM/Chk — compatible-style. |
| CAB2-037 … 042 | ✗ | HHA/NCR replay, CUT 85 package, template packages and sample learning need real machine samples; a HOLZ-HER-style optimiser CSV is provided instead. |
| CAB2-043 | ◐ | Boards CSV and barcode map as separate downloads (no package/README). |
| CAB2-046 | ✗ | PDF production set (reports print from the browser). |
| CAB2-050 | ◐ | All tabs printable through Reports → Print; labels open as their own printable A4 page. |

Report tabs added: Machining (ops + panel drawings), Assembly, Packing, Work order, Purchasing (hardware +
connectors with spares and Quote rates), Edge banding, Profiles. Tools menu: Export CNC (DXF per panel), Export
CNC job (JSON), Export G-code, Export machine format…, Print labels, CNC settings….

## Left to do
- Browser check of the modals, multi-file downloads and the label pop-up.
- Drawer-runner holes use a generic 37/32 pattern; real runner templates (per system and nominal length) belong in hardware data.
- Lift-up fittings, recessed / edge-profile handles and corner folding hinges are flagged, not drilled.
- Simulator, op editing with persistence, process-group on/off, coordinate transforms and post-processor learning (CNC-046…063).
