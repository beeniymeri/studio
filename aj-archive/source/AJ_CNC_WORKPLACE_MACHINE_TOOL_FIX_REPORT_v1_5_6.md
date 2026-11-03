# AJ CNC Machining Studio PRO v1.5.6 — Workplace + Machine Hub + Tooling Fix

## Fixed from the screenshots

1. The editor showing **0 KORPUSE / 0 PJESË** now resolves cabinets first through the same `model_cabinet_instances` path used by AJ Studio, then uses the nested/group geometry fallback. This is intended to make the CNC editor consume the actual SketchUp Workplace cabinets rather than a separate empty source.
2. The Machine Hub showing **0 CNC** now receives the machine payload both from the HtmlDialog ready callback and again after the dialog becomes visible. New V2 preference keys avoid stale cached dialog state.

## CNC machine catalog

The hub contains **46 machine/controller families** covering major woodworking CNC brands plus open/retrofit controllers and a Custom profile. Every profile has a list of accepted/target output routes. Branded native formats are presented as machine-specific targets but are not falsely treated as production-verified until a real sample/postprocessor for the exact controller is configured.

Safe generated outputs available now are:

- AJ-CNC-IR JSON
- DXF
- operation CSV
- configurable generic ISO/G-code preview for open/controller profiles

Native/proprietary targets such as MPR/MPRXE, CIX/BPP, HOP, SCM native variants, etc. are blocked from final native generation unless the profile becomes machine-tested/verified. The system instead defaults branded profiles to a safe neutral format (normally DXF).

## New machining operations

The editor now provides 18 machining operation types, including drilling, shelf holes, Minifix, hinge cup/base, custom groove, back groove, **GOLA notch**, LED slot, dado, rabbet, pocket, cutout, contour, engraving, V-groove and chamfer.

Each operation stores:

- Part ID / barcode link
- face
- AUTO or MANUAL side mode
- X/Y/depth and operation geometry
- machine profile
- CAM bridge
- Tool/Drill ID
- AJ-CNC-IR operation/feature IDs

## Tool Manager in editor

A starter tool library is embedded in the CNC Studio UI: Ø5/Ø8 drills, Ø35 hinge bit, Ø3/4/6/8 end mills, compression cutters, V-bit, slot cutter and Custom tool. Every operation requires a `tool_id`; Custom produces a verification warning.

## Simulator

The 2D/IR simulator now renders the new groove-family and pocket/notch-family operations and keeps the timeline/active-step behavior. Edge-face operations remain displayed as edge operations rather than being falsely projected onto the top face.

## Validation performed in build environment

- Ruby syntax: PASS
- JavaScript syntax for main CNC UI: PASS
- JavaScript syntax for Machine Hub: PASS
- Static integration checks: **15/15 PASS**
- Machine/controller profile count: **46**
- Machining operation types: **18**

A real SketchUp runtime smoke test is still required because the build environment does not run SketchUp Ruby API/HtmlDialog. Native machine programs also require verification against the exact machine/controller and real sample files before production use.
