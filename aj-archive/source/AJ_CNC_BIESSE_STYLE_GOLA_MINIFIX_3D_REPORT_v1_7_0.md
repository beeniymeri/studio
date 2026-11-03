# AJ CNC Studio v1.7.0 — GOLA / Minifix / Biesse-style 3D

## Basis reviewed
The implementation was reviewed against the user-supplied BiesseWorks tutorial video and the supplied GOLA side-panel screenshot. The video presents the workpiece as the main visual object, with machining parameters around it and a compact 3D workpiece representation. The GOLA screenshot shows a true rectangular open-edge notch in the side panel, not a decorative groove in the middle of the face.

## Implemented
- Dedicated SIMPLE-mode GOLA workflow.
- GOLA is represented as a physical outer-profile notch in 2D, 3D, AJ-CNC-IR, and DXF.
- Four notch corners are supported: TOP_LEFT, TOP_RIGHT, BOTTOM_LEFT, BOTTOM_RIGHT.
- User controls notch depth, notch height, and cutter.
- Selected GOLA cutter is explicitly MANUAL so AUTO TOOL does not silently replace it.
- Exact local GOLA `profile_points` are stored in AJ-CNC-IR.
- 3D GOLA simulation follows the notch toolpath instead of showing only a static rectangle.
- Panel 3D is a real extruded polygon, so the notch is visible in the physical panel body.
- Panel 3D supports mouse orbit, wheel zoom, and double-click reset.
- MINIFIX face CAM and horizontal EDGE bore are visually linked in both 2D and 3D.
- Horizontal edge drilling is drawn as an approach/bore into the physical edge, not as a top-face dot.
- Existing linked Minifix semantics remain: CAM_HOUSING + EDGE_BORE + MATE_PILOT.

## DXF behavior
TOP/BOTTOM panel outline is generated from the physical notched polygon when a GOLA profile is present. The GOLA operation is not duplicated as a fake rectangular pocket. This keeps the visible CAD outline and DXF stock outline consistent.

## Verification boundary
Static source validation, Ruby syntax, JavaScript syntax, archive integrity, and independent geometry checks were performed. SketchUp runtime interaction and any native CNC program remain to be validated in the user's SketchUp installation and target CAM/machine. The included test package contains DXF/AJ-CNC-IR geometry only and is not a machine-ready postprocessor output.
