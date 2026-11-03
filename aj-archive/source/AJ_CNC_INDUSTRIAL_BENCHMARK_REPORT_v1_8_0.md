# AJ CNC INDUSTRIAL BENCHMARK — v1.8.0

## Systems benchmarked
HOMAG woodWOP; Biesse bSolid; SCM Maestro; Cabinet Vision S2M; imos iX CAM; SWOOD CAM; ALPHACAM; Vectric Aspire; TopSolid WoodCam; NC-HOPS/CAMPUS.

## Common industrial architecture adopted
1. Physical-part identity (entity_pid)
2. Manufacturing feature/recipe rather than unlinked holes
3. Face/setup assignment
4. Tool assignment and validation
5. Simulation/preflight
6. Machine profile/postprocessor
7. Barcode/job package and traceability

## v1.8.0 canonical recipes
- MINIFIX_3X3_AUTO = CAM_HOUSING + EDGE_BORE + MATE_PILOT
- SYSTEM32_PAIR = paired side rows / front + rear
- HINGE_MECHANISM = cup + plate from real opening/mechanism
- BACK_GROOVE_AUTO
- DRAWER_RUNNER_32
- HANDLE_DRILL
- LED_SLOT / DADO / POCKET / CUTOUT
- FRONT_LIBRARY = decorative front toolpaths integrated into same feature engine

## Safe output policy
AJ_CAM_PACKAGE is an open bridge package containing AJ-CNC-IR, DXF, per-face DXF, CSV, barcode/setup/preflight/process data. Proprietary native formats remain blocked unless an explicit machine adapter/postprocessor has been machine-tested.
