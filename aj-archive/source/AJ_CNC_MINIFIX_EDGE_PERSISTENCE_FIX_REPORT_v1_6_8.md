# AJ CNC Studio v1.6.8 — Minifix EDGE Persistence Fix

## Problem repaired
The v1.6.7 Smart Minifix flow could reject the complete connector during placement when the selected machine profile did not declare the requested edge face/operation, or when generic validation used panel row dimensions that did not match the real local U/V/T basis. In that situation CAM + EDGE + MATE could fail as one transaction and nothing was persisted.

## v1.6.8 changes
- Smart Minifix is now design-first: CAM_HOUSING, EDGE_BORE and MATE_PILOT are generated as mandatory linked operations.
- Machine capability errors (unsupported edge face / operation) no longer cancel connector placement. The EDGE operation is persisted and marked `requires_other_setup=true`, `required_station=HORIZONTAL_DRILLING` for Production Control / setup planning.
- Added exact Minifix geometry validation using the real SketchUp panel U/V/T basis where available.
- Horizontal EDGE operations now carry explicit metadata: `horizontal_drill`, `drill_orientation=HORIZONTAL`, `edge_face`, `edge_center_thickness_mm`, `edge_bore_to_cam_mm`.
- EDGE operation axis is derived from the physical edge: LEFT/RIGHT -> Y span; FRONT/BACK -> X span.
- Apply writes the operations and then reads them back from SketchUp attributes / cabinet registry before commit. A Minifix is accepted only if all three roles are present: `CAM_HOUSING`, `EDGE_BORE`, `MATE_PILOT`.
- UI now explicitly displays `EDGE BORE U RUAJT — SHPIM HORIZONTAL REAL` / `3/3 RUAJTUR` after successful persistence.

## Validation performed
- 57 Ruby files: syntax PASS.
- CNC Studio index JavaScript: syntax PASS.
- CNC Machine Hub JavaScript: syntax PASS.
- Static regression checks: 12/12 PASS for build version, exact geometry validation, design-first machine handling, horizontal metadata, 3-role readback and UI confirmation.

## Runtime boundary
SketchUp runtime with the user's exact cabinet geometry and a physical CNC were not executed in this environment. The build now contains a read-back guard specifically so a UI success response cannot be emitted unless the three linked operations survive persistence.
