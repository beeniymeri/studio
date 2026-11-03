# AJ suite archive (reference for PROFIN)

This folder preserves the old **AJ STUDIO PRO** SketchUp extension suite: its source, its data, and documentation of how every module works. It is the reference for re-implementing the features in PROFIN (the web app in `../profin-studio`, and a possible Windows app later).

It's internal: the PROFIN product itself must not show AJ names, codes or texts.

## Contents

| Folder / file | What it is |
|---|---|
| `source/` | All AJ code and data copied from `%APPDATA%\SketchUp\SketchUp 2026\SketchUp\Plugins`: Ruby (`.rb`), dialogs (`.html/.js/.css`), data (`.json`, `.csv`, about 8,300 cabinet templates), icons, changelogs and validation reports. The folder layout is unchanged. |
| `packages/` | The original distributable `.rbz` packages (AJ STUDIO PRO v1.8.68 and Click Change 2 v1.1). They contain everything, including the `.skp` 3D models. |
| `MANIFEST.csv` | Every AJ file with its size and SHA-256. Rows with `archived=False` are heavy binaries (`.skp` models, about 172 MB) that are not copied into `source/`; they are inside `packages/` and still in the SketchUp Plugins folder. |
| `docs/01-cabinet-engine-part1.md` | Cabinet engine, first half: spec/catalog/template schemas, build pipelines, stretch (`dv`) maths, GOLA, drawers, hinges, labels; checklist CAB-001…062. |
| `docs/02-cabinet-engine-part2.md` | Cabinet engine, second half: editors, materials, cut list, BOM, reports, CNC fronts (201 models), machine exports, project format; checklist CAB2-001…050. |
| `docs/03-cnc-studio.md` | CNC studio: 42 operation types, tools/ATC, 96 machine and 16 CAM profiles, DXF/CSV/G-code, simulator, production control; checklist CNC-001…068. |
| `docs/04-wardrobe-corner-stairs-doors.md` | Wardrobe designer, 100+ corner families, under-stairs, door/front tools, custom parts; WAR/CRN/STR/DOR/PRT checklists. |
| `docs/05-cabinet-ui-and-library-tools.md` | Dialog front-ends, Component Finder, component editor, room builder, offer tool; UI/CF/RK/RB/OF checklists. |
| `docs/06-other-modules.md` | Launcher, Click Change, Floor Studio, Wall Decor, Radius Panel, sink, Architect, Wall Layout, Worktop, Component Controller, Project & Offer; 76-item checklist. |
| `docs/status-P*.md` | What each porting package implemented in PROFIN (✅ done, ◐ partial, ✗ not yet). |
| `docs/PORTING_STATUS.md` | Combined porting status across all modules. |

## Notes for a future Windows app

- **The data is the most valuable part:** `source/modules/armendi_cabinet_studio_pro/aj_cabinet/data/` holds the catalog indexes, 3,610 standard + 4,540 GOLA templates, hardware presets, handles and GOLA references.
- **Geometry comes from data, not rules:** the old engine stored pre-built geometry in the template JSONs, with stretch vectors for resizing (doc 01 §4). PROFIN instead generates geometry from rules (`profin-studio/js/core/cabinet.js`), which is easier to port to any platform.
- **Known bugs:** the docs list bugs found in the old code (for example an undefined variable in delete, bounding-box height mix-ups, and a CNC setup sheet that is called but never defined). Don't carry them over.
