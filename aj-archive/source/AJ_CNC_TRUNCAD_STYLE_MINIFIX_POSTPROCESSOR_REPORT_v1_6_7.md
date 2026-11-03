# AJ STUDIO PRO v1.6.7 — CNC TrunCAD-style Minifix + Reference Postprocessor Lab

## Qëllimi
Ky build avancon AJ CNC Studio në drejtim grafik/CAM: vendosje e Minifix-it direkt mbi panel me maus, lidhje e pandashme FACE CAM + horizontal EDGE BORE + MATE PILOT, ruajtje preset-esh të hardware-it dhe import i një folderi reference të daljeve TrunCAD/CAM për të mësuar strukturën e postprocessor-it sipas makinës.

## Çfarë u hulumtua
- TrunCAD publikon rrjedhë projektim → production/CNC export, por gjithashtu e deklaron qartë se CNC export kërkon **individual postprocessor setup**. Prandaj nuk ekziston një fajll universal që mund të riemërtohet për çdo CNC.
- HOMAG woodWOP 9 përdor grafikën e workpiece-it si qendër të programimit; drilling/pockets/macros mund të futen me drag & drop dhe pozicioni i drop-it bëhet insertion point.
- Biesse bSolid përdor 3D CAD/CAM, simulation of machining operations dhe virtual prototyping/collision-oriented verification.

## 1. SMART MINIFIX me maus
Te SMART MINIFIX u shtuan dy mënyra:
- **VENDOS 1 ME MAUS** — një klik krijon një lidhje të plotë.
- **VENDOS DISA** — modalitet kontinu; çdo klik krijon një Connection ID të ri.

Në PANEL 2D shfaqet ghost preview përpara klikimit. AUTO kontrollon edge-in kandidat dhe e peshon me kontaktin real me panelin çift. Mund të bllokohet manualisht LEFT/RIGHT/FRONT/BACK.

### Snap
Vendosja me maus ka FREE, 1 mm, 5 mm dhe 32 mm System snap.

## 2. Një Minifix = 3 operacione të lidhura
Çdo klik/preset krijon:
1. `MINIFIX_CAM` / `CAM_HOUSING` në faqen e panelit host.
2. `MINIFIX_DOWEL` / `EDGE_BORE` në LEFT/RIGHT/FRONT/BACK — operacion horizontal real.
3. `MINIFIX_BOLT_PILOT` / `MATE_PILOT` në panelin çift.

Të tria marrin të njëjtin `connection_id`; grupi merr `connection_group_id`. Në 2D shfaqet lidhja `MINIFIX FACE ↔ EDGE`. MOVE CNC vazhdon të rillogarisë të tre përpunimet së bashku.

## 3. Ruajtja e preset-it
Nga karta SMART MINIFIX mund të ruhen receta user:
- B / center distance
- housing diameter/depth
- edge bore diameter/depth
- mate pilot diameter/depth

Preset-et ruhen në AppData `AJ_STUDIO_PRO/CNC_Connector_Presets/` dhe paraqiten përsëri në listë. Statusi i tyre është USER_PRESET_VERIFY_HARDWARE që përdoruesi të verifikojë artikullin real para prodhimit.

## 4. TrunCAD / CAM Reference Folder Import
Machine Hub → POSTPROCESSOR LEARNING LAB ka komandë të re:
**IMPORTO TRUNCAD / CAM REFERENCE FOLDER**.

Përdoruesi zgjedh folderin e output-eve të veta të licencuara. Importuesi:
- lexon rekursivisht vetëm extension-et reference/output të lejuara;
- ruan çdo sample byte-for-byte;
- llogarit SHA256;
- nuk ekzekuton asnjë sample;
- injoron EXE/DLL/RBZ/RBE/databaza dhe aplikacionet e mbrojtura;
- klasifikon filename-et si vertical drill, horizontal drill, hinge, groove, pocket, contour, tool change, second setup etj.;
- i fut në Learning Lab për static/variable comparison dhe coverage matrix.

Formatet e pranuara si **reference**, jo automatikisht si native generator: MPR/MPRX/MPRXE, CIX, BPP, HOP, PGM/PGMX, TPA, NC/CNC/TAP/G-code, XML, CSV, TXT/CFG/INI/JSON, DXF dhe post/config text formats.

### Kufiri i rëndësishëm
Ky build **nuk kopjon kodin pronësor të TrunCAD** dhe nuk pretendon se një sample është postprocessor. TrunCAD vetë kërkon individual postprocessor setup. Sample pack përdoret për të mësuar mapping-un e makinës; native generator aktivizohet vetëm pasi adapteri të implementohet, importi CAM të verifikohet dhe operatori të bëjë dry-run/test fizik.

## 5. Machine/CAM validation workflow
Rrjedha mbetet:
`AJ-CNC-IR → capability/tool mapping → process plan → postprocessor learning/mapping → CAM verification → machine test → native-ready`.

Statuset:
- DRAFT
- SAMPLE_PARSED
- STRUCTURE_VERIFIED
- CAM_VERIFIED
- MACHINE_TESTED

## 6. Përmirësim i refresh-it
Pas një klikimi Minifix dhe refresh-it nga SketchUp ruhet `pid + code` i panelit aktiv, kështu përdoruesi nuk hidhet automatikisht te paneli i parë i korpusit gjatë vendosjes së shumë Minifix-ave.

## 7. Çfarë u ruajt nga build-et ekzistuese
- Workplace/Cabinet resolver
- Part ID + Barcode
- 2D/3D/Cabinet CAD
- linked Minifix CAD MOVE
- Fixed Drill Head + Horizontal Head + ATC
- Biesse-style gang drilling / System32 planner
- Live simulator PLAY/PAUSE/STOP
- Production Control / Process Queue
- Front CNC toolpaths
- Postprocessor Learning Lab

## Validation
- 57 Ruby files: syntax PASS
- CNC Studio JavaScript: node syntax PASS
- Machine Hub JavaScript: node syntax PASS
- v1.6.7 static feature checks: 19/19 PASS

## Jo të deklaruara si të testuara
Nuk ka runtime të SketchUp në mjedisin e build-it dhe nuk ka lidhje me një CNC fizike. Prandaj runtime-i real i HtmlDialog/SketchUp, native postprocessor-i dhe machine motion nuk shënohen si të testuara pa prova reale.
