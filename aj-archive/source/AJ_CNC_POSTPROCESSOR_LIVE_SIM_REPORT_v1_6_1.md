# AJ CNC MACHINING STUDIO PRO v1.6.1 — Postprocessor Learning Lab + Visible Live Simulator Controls

## Problem addressed
The simulator already contained PLAY/PAUSE/STOP logic, but the controls lived in the lower timeline and could be outside the user's visible working area. The machine hub also had only machine/CAM catalog selection; the POSTPROCESSOR tab in the editor was informational rather than an operational workflow.

## Live simulator UI repair
A floating simulator dock is now shown whenever **PANEL 3D + LIVE SIMULATOR** is active. It contains large **PLAY LIVE**, **PAUSE**, **STOP**, previous/next step and speed controls. The dock remains above the 3D SVG and therefore does not depend on the timeline being visible. The state label is synchronized with the simulator state and current spindle tool.

The existing simulator state machine remains: **TOOL_PICK / TOOL_RETURN -> MOVE -> CUT -> RETRACT -> next operation -> FINISH_RETURN -> HOME**. The 3D machine rig shows the ATC magazine and machine head/tool during the sequence.

## CNC Postprocessor Learning Lab
The Machine Hub now has a third functional tab: **POSTPROCESSOR LEARNING LAB**. For the selected CNC profile the operator can:

1. choose the target machine/controller profile;
2. label a real sample by operation type;
3. enter known values used in that sample (X, Y, depth, diameter/width, tool ID, thickness);
4. choose a real machine/CAM file from disk;
5. store it byte-for-byte with SHA256 evidence;
6. analyze text/binary type, extension, markers, line count and known-value occurrences;
7. load multiple comparable samples and run **RE-LEARN**;
8. view a coverage matrix and STATIC/VARIABLE line evidence;
9. generate a safe CNC test package for CAM import;
10. manually promote the evidence status to **CAM_VERIFIED** and later **MACHINE_TESTED** only after the required real checks.

## Validation model
Statuses are evidence-based:
- `DRAFT`: no usable sample evidence;
- `SAMPLE_PARSED`: at least one sample exists but required coverage is incomplete;
- `STRUCTURE_VERIFIED`: all required sample categories for the selected machine profile are represented;
- `CAM_VERIFIED`: operator confirms import/verification in the target CAM;
- `MACHINE_TESTED`: operator confirms physical/dry-run test on the real target machine.

A machine supporting edge faces requires a horizontal-drilling sample. Router/nesting/3-axis/5-axis profiles also request contour evidence. The baseline matrix includes vertical drilling, hinge machining, groove and tool-change evidence.

## Important limitation
The Learning Lab deliberately **does not** turn an arbitrary proprietary sample into an executable postprocessor by changing file extensions or globally replacing numbers. Binary/proprietary files are stored as evidence only. A native generator is enabled only when a real controller-specific adapter/mapping is implemented and machine-tested. Safe AJIR/DXF/CSV/generic ISO paths remain available where supported.

## Static / unit validation performed
- `ruby -c` passed for all 32 Ruby files in the plugin source tree.
- JavaScript syntax passed for both CNC Studio UI and Machine Hub UI using `node --check`.
- Catalog counts verified: 96 CNC profiles, 16 CAM programs, 42 tools, 39 machining operations.
- Postprocessor core unit test created 10 sample files across 5 required roles for `universal_p2p`; Re-Learn returned `STRUCTURE_VERIFIED`, complete coverage and 5 learning groups.
- No SketchUp runtime or physical CNC test was claimed as completed in this environment.
