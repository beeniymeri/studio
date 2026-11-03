# AJ STUDIO PRO v1.6.6 — CAD Move / Linked Minifix / Back Groove Long-Side Fix

## Problem reproduced from the screenshots
- The automatic back-panel groove could follow the short local panel axis because `BACK_GROOVE` was hard-coded to axis `Y`.
- SMART MINIFIX generated the three logical operations, but the user could not reposition the connector graphically after applying it.
- The horizontal Minifix edge bore was difficult to recognize visually in the panel simulator.

## Implemented changes
1. **Back groove follows the long physical panel side**
   - AUTO chooses X when panel length >= width, otherwise Y.
   - New editable parameters: `reference_edge`, `rear_offset_mm`, `end_clearance_mm`.
   - `LONG_EDGE_1` / `LONG_EDGE_2` lets the operator flip the groove to the opposite long edge for rotated/imported cabinets.

2. **SMART MINIFIX is a linked machining connection**
   - CAM housing, horizontal EDGE bore, and mate-panel pilot keep the same `connection_id`.
   - Stored metadata: `connection_edge`, `connection_s_mm`, `b_mm`.
   - EDGE bore remains a true horizontal face operation (`LEFT/RIGHT/FRONT/BACK`) with its Y coordinate at the physical panel mid-thickness.

3. **CAD MOVE**
   - New `MOVE CNC` mode in PANEL 2D CAM.
   - Operation handles are selectable and draggable.
   - For normal operations the new coordinates are validated and stored.
   - For SMART MINIFIX, dragging CAM / EDGE / PILOT recalculates and writes all three linked operations together. The mate pilot is reprojected through the real SketchUp transforms.

4. **Edge-hole visualization**
   - Operation list labels edge machining explicitly (`EDGE LEFT/RIGHT/FRONT/BACK`).
   - PANEL 3D now draws a visible horizontal-bore segment and `EDGE Ø...` label, not only an ellipse on the border.

## Safety / production status
This build changes machining metadata and simulator visualization. Native machine programs still depend on the selected machine profile/postprocessor and should be verified in the target CAM/controller before physical machining.
