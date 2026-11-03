# AJ STUDIO PRO v1.6.4 — Smart Minifix + Front Toolpath CAM

## Qëllimi
Ky build avancon Minifix-in nga dy vrima të pavarura në një **feature lidhjeje mes dy paneleve** dhe lidh modelet ekzistuese të fronteve me AJ-CNC-IR, preview 2D/3D, simulator dhe eksport CAM.

## Smart Minifix
- Connector recipe library: 5 preset-e fillestare (Shop/Custom, Häfele Minifix 15 + M200 B24/B34, Hettich Rastex 15 + Twister/Rapid).
- Çdo Minifix fizik krijon 3 operacione me të njëjtin `connection_id`: CAM_HOUSING, EDGE_BORE, MATE_PILOT.
- `connection_group_id` mban bashkë të gjithë Minifix-at e të njëjtës lidhje.
- AUTO EDGE krahason kontaktin gjeometrik të panelit kryesor me panelin çift; fallback-i me role përdoret vetëm kur transformimi nuk zgjidhet.
- B, diametrat dhe thellësitë janë të editueshme. Nuk përdoret më një kombinim i vetëm 15/8/34 për çdo hardware.
- Eksporti CSV/AJIR ruan recipe, connection role, hardware code dhe mate part.

## Front CNC
- U gjetën 201 modele ekzistuese në `CNC_FRONT_MODELS`.
- Fronti i aplikuar në SketchUp lexohet nga metadata ekzistuese; alternativisht modeli mund të zgjidhet manualisht nga biblioteka CNC.
- Frame, split, motif dhe panel-pocket shndërrohen në `FRONT_TOOLPATH` / `FRONT_POCKET`.
- Strategjitë: AUTO_PROFILE, END_MILL, V_CARVE, BALL_NOSE dhe POCKET_BOUNDARY.
- PATH ruhet në AJ-CNC-IR me pikat reale 2D, start depth, total depth, tool strategy dhe model/feature source.
- Simulatori 2D/3D tani vizaton path-in progresivisht dhe koka ndjek toolpath-in gjatë PLAY.
- DXF kryesor dhe FACE_TOP DXF eksportojnë path-et. Generic ISO preview eksporton profile të thjeshta; pocket clearing mbetet i bllokuar pa strategji/postprocessor të verifikuar.

## Referenca teknike të përdorura në projektim
- Häfele Minifix M200: B24/B34, direct-fixing Ø5, bolt hole Ø8; Minifix 15 housing Ø15 dhe depth sipas variantit.
- Hettich Rastex 15: B24/B34 dhe variante Twister/Rapid sipas hardware-it.
- woodWOP: workpiece-oriented macros me drilling/routing dhe grafikë 3D.
- Maestro lab: DXF, automatic hole recognition, program generation dhe CAD toolpath simulation.
- bSolid: 3D CAD/CAM, machining-operation simulation dhe virtual prototyping.
- Vectric Aspire: 2D/3D toolpaths, engraving dhe animated toolpath preview.

## Kufizime të deklaruara
- Nuk ka një 'Minifix universal' me një dimension të vetëm: receta duhet të verifikohet me kodin real të housing/bolt/dowel.
- Pocket boundary nuk është vetvetiu pocket-clearing toolpath; kërkon strategji CAM ose postprocessor të verifikuar.
- Native MPR/MPRXE/CIX/BPP/HOP/PGMX etj. nuk deklarohen machine-ready vetëm nga extension-i.
- Runtime real në SketchUp dhe test fizik në CNC nuk janë kryer në këtë ambient.
