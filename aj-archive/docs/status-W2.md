# Status W2 — CNC studio and production exports (round 2)

New files (all in `js/production/`): `edits.js` (manual ops stored in `def.cnc`, linked moves, mouse connectors, read-back),
`audit.js` (health / completeness audit), `process.js` (CAM catalogue, strategies, cutting data per material, per-machine
process profile, machine coordinate transform, process queue), `simulator.js` (plan, timed state machine, 2D playback,
projected 3D panel, controller), `editor2d.js` (2D drag editor + mouse connector placement), `learn.js` (post-processor
learning lab, ISO dialect, saw template learning: CSV / XML / HHA / NCR / CUT 85, template store with SHA-256),
`dxfref.js` (DXF reference import, layer parser, comparison), `prodmat.js` (production-material mode, machine material
aliases, machine material list import), `workspace.js` (Tools → CNC workspace… dialog).
Changed: `machining.js`, `exports.js`, `reports.js`, `barcode.js` (SHA-256, CRC-32, store-ZIP writer), `js/modules/production.js`.
No core / data file edited (W1's `contours.js` `cncLayout` and `data/fronts.js` `cncModel` are imported read-only).

Where things are stored: manual edits → `definition.cnc` (saved in the project JSON, one undo step per edit); production
materials / mode → `room.production` (project); process profiles, learning lab, saw templates, material aliases → this
browser per machine id (`profin-cnc-process`, `profin-cnc-lab`, `profin-cnc-templates`, `profin-cnc-aliases`).

Verified in Node (no browser): `node --check` on every touched file; `test2.mjs` → 1824 items, 0 bad; `p2a–p2d` (round-1
tests) unchanged, 13-unit job 0 validation errors; new scratchpad tests `w2a` (front decor per style, lift, fold hinges,
runner templates, recessed / edge handles), `w2b` (edits: linked move, mouse connector, delete group, override, stale
edit, save/load round trip, audit, process profile + transformed G-code, queue, test piece, ZIP package — unzipped with
PowerShell, manifest SHA-256 = Get-FileHash), `w2c` (simulator, editor geometry, DXF round trip 46/46 holes matched,
layer parser, CSV / XML / HHA / NCR learning + replay, template package, lab ladder, dialect, production materials),
`w2d` (workspace on a stub DOM: every tab in simple + advanced mode, add / drag / mouse-place / apply / delete ops,
scan, process save, package, test piece, audit CSV, materials save — no `undefined` / `NaN` in any HTML), `w2e` (lab
promotion to MACHINE_TESTED with full coverage), `w2f` (engine notch plan incl. vertical-channel recess, notch off,
185 CNC models × 2 fronts → 0 op errors, finite sim, G-code; shaped pocket, front-editor contour).
The browser UI (pointer drag in the SVG, file pickers, folder picker, downloads) still needs a manual check.

Legend: ✅ done · ◐ partial / adapted · ✗ not done

## Doc 03 — CNC studio

| ID | | Note |
|---|---|---|
| CNC-001 | ✅ | Typed ops per physical panel (unit definition + panel code); generated base + persisted manual edits (`def.cnc`, schema PROFIN-CNC-EDITS/1). |
| CNC-007 | ✅ | AUTO face / tool / position from geometry; per-op tool override (AUTO or a library tool) and per-group tool override in the process profile. |
| CNC-010 | ✅ | Manual add / move / delete / field override stored per panel in `def.cnc` with a revision counter, replayed on every job build (edits.js `applyEdits`); stale edits (target op gone) reported, never applied. Saved with the project, undoable. |
| CNC-011 | ✅ | Every edit = one `model.op` (single undo step); an error inside the edit aborts the whole step. |
| CNC-013 | ✅ | Regeneration still replaces the generated base; manual edits survive on top. |
| CNC-020 | ✅ | Deterministic generated ids; mouse / manual ops get unique `OP-M…` / `CN-M…` ids per click. |
| CNC-022 | ✅ | Read-back after every write: the unit is rebuilt and every connector link must have all its roles (cam 3/3, dowel 2/2) or the step is undone (workspace `commit`). |
| CNC-023 | ✅ | Linked move: dragging any op of a cam connector (cam + edge bore + bolt pilot on the mate) or dowel pair moves the whole group along the joint edge, mate positions mapped through world axes; bounds checked before saving. Linked delete too. |
| CNC-024 | ✅ | Health audit (audit.js): ids/size/material, op validation, connectors complete / missing / duplicate / orphan, hinge cups vs plates per door, shelf rows in pairs, machine faces, tools not on the machine, stale edits, switched-off groups, starter-template count → ERROR / WARN / READY. "CNC audit" report tab, workspace tab, CSV, included in the job package. |
| CNC-029 | ✅ | Front decor router ops from the front styles: shaker pocket, raised (ring pocket + ball-nose bevel), routed line, V / fluted grooves, shaker + grooves, J-pull grip rebate, and the 185 CNC models (`cncLayout` relief faces → pockets, narrow grooves → V-bit centre lines, shaped arch / cathedral pockets → polygon pocket with zig-zag clearing, motif strokes → V-carve). Uses the same layout function as the engine; outer face from geometry. machining.js `frontDecor`. |
| CNC-030 | ◐ | Face from geometry (outer face, TOP or BOTTOM); feature ids not separately verified (decor is regenerated, not stored). |
| CNC-031 | ◐ | CNC settings flags + front decor and lift-hole switches; no separate auto-plan preview. |
| CNC-033 | ◐ | 31 machine profiles (was 13): Biesse ×5, HOMAG ×5, SCM ×3, HOLZ-HER ×4, Felder, Masterwood, Alberti/Vitap, ShopBot, LinuxCNC, Mach3/4, GRBL, Siemens, KDT, Nanxing, Weihong, FANUC, Heidenhain, custom. |
| CNC-034 | ✅ | CAM catalogue (16 programs, reference only, DXF bridge), 17 tool strategies, cutting data per material class (chipboard, MDF, plywood, solid wood, HPL, acrylic, aluminium, stone = not routable) via chip load; process.js, workspace "CAM catalogue" tab. |
| CNC-037 | ✅ | Per-face DXFs + FACE_DXF_MAP.csv (machine formats + job package). |
| CNC-039 | ✅ | G-code now also mills RECT pockets (offset rings), PATH profiles / pockets / V-carve, design contours (shaped fronts, notched sides); uses the process profile. |
| CNC-040 | ✅ | Job package as one ZIP: per-panel DXF, face DXFs + map, G-code, JSON, ops CSV, barcode map, boards, queue, process profile, audit, README, manifest JSON + MANIFEST_SHA256.txt. |
| CNC-042 | ✅ | Test piece 300 × 200 × 18 (hole row, mark hole, groove, pocket, edge bore) as ZIP with README / DXF / CSV / JSON / G-code — Tools → Export CNC test piece, workspace button. |
| CNC-046 | ✅ | Simulator plan: cycles per hole or per gang (bank of 5, pitch 32/64 → 5/3 holes at once), source boring head / horizontal head / tool changer, optimise by source → tool → face. |
| CNC-047 | ✅ | Timed state machine SETUP (turn-over) / TOOL_CHANGE / HEAD_SELECT / MOVE / CUT / RETRACT / HOME with rapid / feed / plunge times → per-panel and whole-job time estimate. |
| CNC-048 | ✅ | Play (resumes), pause, stop, step ◀ ▶ per cycle, timeline slider, speed 1–64×, HUD (stage, op, tool, slot, gang, cycle n/N, holes, time, tool changes). |
| CNC-049 | ◐ | Projected 3D panel (SVG, drag to orbit, double-click reset) with top holes, edge bores, grooves; no horizontal tunnels / animated paths in 3D. |
| CNC-050 | ✗ | No cabinet 3D view inside the workspace (the main viewer shows the cabinet). |
| CNC-051 | ✅ | 2D editor: pick within 30 px, drag with snap, edge bores slide along their edge, re-validated + read-back on drop (editor2d.js + edits.js). |
| CNC-052 | ✅ | Mouse connector: ghost on the nearest joint edge, snap free/1/5/32, click = new connector cloned from the nearest one on that edge (both panels), stays in placing mode until "Select / move". |
| CNC-053 | ◐ | Full rebuild after each write (fast enough, no optimistic merge); active panel kept by unit + code. |
| CNC-055 | ✅ | Process groups on/off and order in the profile; switched-off ops stay in the design, left out of G-code / queue / simulation / package. |
| CNC-056 | ✅ | Per-group parameters: tool override, feeds from tool recipe / CAM catalogue / manual (feed, plunge, rpm), allowance, Z offset, step %, compensation, entry, direction — used by G-code, simulator, queue. |
| CNC-057 | ✅ | Machine coordinate transform (origin corner, mirrors, rotation 0/90/180/270, axis signs) in the process queue, and in the G-code when "apply to G-code" is on; DXF stays panel-local. |
| CNC-058 | ◐ | Audit before the package: errors ask for confirmation (not a hard block). |
| CNC-059 | ✅ | Connector completeness + cup/plate check in the audit. |
| CNC-060 | ✅ | Layer parser (PROFIN layer names, Z/D/C/W tokens, drilling / side drilling / groove / pocket / contour words, ABF-style aliases) with layer audit; edge-face sheets recognised; no geometry guessed from unknown layers. dxfref.js. |
| CNC-061 | ✅ | Learning lab per machine: sample roles, byte-exact copy (≤ 256 kB, base64) + SHA-256, format guess, markers, known-value line hits, fixed / variable lines over ≥ 2 samples; ISO samples teach a dialect (header, footer, tool change, decimals, G00, line numbers, comment style) applied to PROFIN G-code. Natives analysed only. |
| CNC-062 | ✅ | Reference folder import (folder picker, extension allow-list, ≤ 500 files, ≤ 100 MB, multilingual filename → role) + DXF reference import of a panel compared with the generated one; missing holes can be added as manual ops. |
| CNC-063 | ✅ | Ladder DRAFT → SAMPLE_PARSED → STRUCTURE_VERIFIED (automatic) → CAM_VERIFIED → MACHINE_TESTED (operator, needs full role coverage); saw templates UNVERIFIED → TEMPLATE_MATCHED → STRUCTURE_VERIFIED → MACHINE_TESTED. |
| CNC-064 | ✅ | Simple mode (editor, simulator, audit, short op list) / Advanced mode (process, materials, lab, saw templates, DXF reference, CAM, full op fields, tool override, count/pitch, skip flag); remembered per browser. |
| CNC-065 | ✅ | Scan field (USB scanner types + Enter): copy barcode, base barcode, Part ID or P<pos>-<code> opens that panel (identity, ops, editor). Does not select the 3D unit on purpose (the Delete key would act on it). |
| CNC-066 | ✅ | Machine-level config (process profile, lab, templates, aliases) per machine id in this browser; project data in the model. |
| CNC-012, 014–019, 021, 025–028, 032, 035, 036, 038, 041, 043–045, 054, 067, 068 | — | As in round 1 (status-P2.md); handleless notches now come from the engine's notch plan (exact depth incl. the vertical-channel recess, radius carried, notch off honoured) and the machined outline follows the engine contour. |

Hardware drilling upgrades (◐ items of round 1, still "verify" starter data): drawer runner patterns per system family
(box system / concealed / ball slide, `RUNNER_TEMPLATES`), lift-up fittings (side + front bracket holes, bi-fold drilled
once), recessed pull pocket, edge / tab handle pilots on the inner face, folding corner hinges (connector cups on door A,
arm plate on door B) — all flagged VERIFY_* and counted in the audit.

## Doc 02 — exports

| ID | | Note |
|---|---|---|
| CAB2-007 | ✅ | Production-material mode in `room.production`: REAL swaps material / thickness per role (carcass, fronts, backs, drawer boxes, kickboards, fillers) before every saw / CNC export (cut lists, PTX, XML, CSV, boards, barcode map, job JSON). Workspace → Materials. |
| CAB2-008 | ✅ | Machine material aliases `material|decor|T.TT` → machine name, fallback `material|*|T.TT`; per machine id (default holzher_cut85); names from an imported .hhm / .xml / .csv / .txt material list. |
| CAB2-012 | ◐ | + process queue CSV, face DXF map, audit CSV; no Summary / Requirements CSVs. |
| CAB2-034 | ◐ | 31 machine profiles (incl. 4 saw profiles). |
| CAB2-037 | ✅ | HHA strict replay from the user's sample: header / setup kept, E-records per row with the edge-mask template (nearest Hamming), tokens 2/5/6/7/8/10/11/41 (+23 when the sample mirrors qty), number format of the sample, M-records cloned only if present; validation (E count, token layout, sequential ids, header unchanged). learn.js `writeHHA`. |
| CAB2-038 | ✅ | NCR replay with native scale (10 when sheet ≥ 10000): date, job, sheet size, I-records cycled, s/o/C qty (S only when learned dynamic); A0/K0 layout only for the identical cut list, otherwise refused. |
| CAB2-039 | ✅ | CUT 85 package = HHA + NCR per material + Error.txt (template copy or UTF-8 BOM only) + README, as ZIP. |
| CAB2-040 | ✅ | Template originals stored byte for byte (base64) with SHA-256 and re-verified; only generatable formats are written, static / binary files never copied. Limited by browser storage (refused with a message when full). |
| CAB2-041 | ✅ | Learn from a CSV / TXT / TSV sample: delimiter, multilingual header aliases (EN/SQ/DE/FR/IT), length + width required, constant columns replayed, number format kept. |
| CAB2-042 | ◐ | XML: repeated-record scoring, first record cloned per part with mapped attributes / texts; board (context) values are not rewritten. |
| CAB2-043 | ✅ | Boards CSV (+ machine material) and barcode map inside the job package with a README. |
| UI-12 | ◐ | Aliases feed all W2 exports; nesting group names (W4) do not use them yet. |

## Left to do
- Browser check of the workspace (pointer drag in the SVG, file / folder pickers, multiple downloads).
- Cabinet 3D view and animated 3D toolpaths in the simulator; head setup editor (CNC-043).
- Generated op ids depend on the generation order, so a design change can make an override stale (reported by the audit).
- Real drilling data for runner / lift / handle templates must come from the suppliers' sheets.
