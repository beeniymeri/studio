# AJ STUDIO PRO v1.5.5 — CNC Workplace Resolver + CNC Machine Hub

## Problem corrected
The CNC Machining Studio in v1.5.4 could show an empty part list because its discovery path depended on the legacy Cut List/model cabinet resolver. The CNC button also opened the existing Machine Export Center, which is the panel-saw/sharra workflow rather than a CNC machining-center selector.

## Implementation
- Added a dedicated **SketchUp Workplace Resolver** in `aj_cnc_studio/main.rb`.
- Detects current AJ cabinets, older AJ cabinet definitions, nested cabinets, and group-based cabinet containers with real AJ part entities.
- Uses the normal production rows when possible and falls back to the real SketchUp part geometry when the template/BOM resolver cannot return rows.
- Keeps `pid + part code + Part ID + barcode + AJ-CNC-IR` attached to the same real part entity.
- CNC UI now groups the list as **Korpus -> Pjesët** and shows counts for cabinets, parts, operations, and barcodes.
- The CNC toolbar button now opens **AJ CNC MACHINE HUB**, not the saw export dialog.
- CNC Machine Hub lists CNC machining-center/router profiles and can activate the selected profile back in Machining Studio.
- Existing saw export functionality is intentionally unchanged and stays in Cut List/Nesting.

## Static validation
- Ruby syntax: PASS (`main.rb`, `aj_cnc_studio/main.rb`).
- JavaScript syntax: PASS for both `index.html` and `machines.html` scripts.
- Dedicated CNC Machine Hub callback: PASS.
- Legacy saw hub is no longer called from the CNC editor: PASS.
- Workplace resolver functions and geometry fallback: present.

## Runtime note
A real SketchUp runtime test still requires opening the RBZ in SketchUp with actual workplace cabinets. Native proprietary CNC output remains dependent on a verified machine/CAM sample or documented postprocessor profile.
