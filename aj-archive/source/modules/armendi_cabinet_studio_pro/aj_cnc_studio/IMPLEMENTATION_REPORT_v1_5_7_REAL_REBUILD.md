# AJ STUDIO PRO v1.5.7 — CNC REAL WORKPLACE / CAM / MACHINE / SIMULATOR REBUILD

## Pse u bë ky rebuild

Në build-in e kaluar UI hapej, por screenshot-et reale tregonin `0 CNC`, `0 KORPUSE`, `0 PJESË` dhe nuk shfaqeshin komandat e përpunimit. Kjo nuk trajtohet më si problem kozmetik. v1.5.7 ndryshon mënyrën e bootstrap-it të HtmlDialog-it dhe mënyrën si CNC Studio lidhet me pjesët parametrike të AJ Studio.

## Ndryshimet kryesore

1. **Bootstrap i të dhënave në HTML para hapjes së dialogut.** Machine Hub dhe Machining Studio nuk varen më vetëm nga `add_action_callback('ready')`. Payload-i fillestar futet Base64 në dokumentin HTML dhe callback-u mbetet vetëm si refresh/fallback. Kjo synon drejtpërdrejt simptomën `0 CNC / 0 korpuse` nga callback race.
2. **UI JavaScript ES5-compatible.** U hoqën optional chaining (`?.`), nullish (`??`), spread, arrow functions, `let/const` dhe `.includes()` nga dy UI-të CNC, për kompatibilitet më të mirë me Chromium/CEF të versioneve të ndryshme të SketchUp.
3. **Workplace resolver + production resolver.** CNC lexon së pari `model_cabinet_instances` të motorit real AJ Cabinet, pastaj bën scan fallback për Group/Component/nested/legacy. Pjesët parametrike që nuk kanë child entity të veçantë ruhen në registry të korpusit sipas kodit të pjesës.
4. **Part ID / Barcode / AJ-CNC-IR në një rrjedhë.** Operacionet e CNC ruhen ose në pjesën reale ose në registry të korpusit, jo në një BOM paralel.
5. **96 profile CNC + Custom/OEM.** Familjet mbulojnë P2P, nesting, vertical, six-sided drilling, routers, 3/4/5-axis dhe OEM/controller-based profiles. Emri i një makine në katalog nuk nënkupton që formati proprietar është i verifikuar në makinë.
6. **16 programe CAM/CNC në katalog:** TrunCAD, bSolid, woodWOP, Maestro CNC, Maestro lab, CAMPUS, NC-HOPS, ALPHACAM, CABINET VISION, SWOOD CAM, woodLAB CAM, Vectric Aspire, VCarve Pro, VCarve Desktop, Cut2D Pro, Cut2D Desktop.
7. **39 lloje operacionesh:** shpime, System 32, horizontal drilling, through/countersink/counterbore, minifix, dowel, confirmat, Rafix, Cabineo, Clamex, hinge cup/base, drawer runner, handle drilling, grooves, back groove, LED, GOLA notch/side/end relief, dado, rabbet, slot, saw groove, pocket, cutout, mortise, outer/inner contour, arc/radius, engraving, V-groove, chamfer dhe bevel.
8. **42 vegla/burgji.** Për çdo operacion ruhet `tool_id` logjik dhe `machine_tool_id`/numri real i veglës në CNC, plus RPM/feed/plunge kur përdoruesi i cakton.
9. **AUTO / MANUAL side.** AUTO përdor rol të panelit si heuristic për operacionet edge; përdoruesi mund ta mbishkruajë me TOP/BOTTOM/LEFT/RIGHT/FRONT/BACK. AUTO nuk ndryshon dimensionet e mobiljes.
10. **Simulator 2D/IR data-driven.** Paraqet drill patterns, line machining, rectangular pockets/cutouts/GOLA, arc/radius dhe operacionin aktiv në timeline. Kjo është simulim i AJ-CNC-IR; kinematika reale e holder-it, pods/clamps dhe collision e makinës kërkon model/profil të verifikuar.
11. **Machine Hub i ndarë nga sharra.** Machine Hub CNC ka tab për CNC machines dhe tab për CAM/programet. Zgjedhja mund të kthehet te CNC Studio.
12. **Eksport i sigurt.** AJIR, DXF, CSV dhe generic ISO/G-code për operacionet e mbështetura. Formatet proprietare (p.sh. MPR/MPRXE/CIX/BPP/HOP/PGM/PGMX/TPA) mbeten të bllokuara kur profili nuk është `machine_tested`; sistemi nuk shpik postprocessor.

## Hulumtimi i përdorur për arkitekturën

- TrunCAD deklaron CNC export dhe kërkon setup individual të postprocessor-it për lidhjen CNC.
- bSolid është CAD/CAM me simulim të përpunimeve dhe virtual prototyping.
- woodWOP përdor DXF workflows; HOMAG dokumenton MPRX/MPRXE në versionet e woodWOP.
- Maestro lab dokumenton import DXF, automatic hole recognition, generation nga DXF dhe toolpath simulation.
- HOLZ-HER CAMPUS/NC-HOPS dokumenton CAD/CAM imports, NC-HOPS, DXF import dhe process simulation.
- ALPHACAM përdor postprocessor për machine-ready code.
- CABINET VISION/S2M gjeneron machine-ready G-code dhe xMachining punon me DXF të layer-uar, tooling dhe simulation.
- SWOOD CAM liston postprocessorë për woodWOP, BiesseWorks/bSolid/ISO, Xilog/Maestro, TPA/F4Integrate dhe NC-HOPS.
- woodLAB CAM liston postprocessorë për Biesse, Homag/Weeke, Morbidelli/SCM, Format4, KDT, TPA, OSAI e të tjerë.
- Vectric e ndan toolpath-in e brendshëm nga postprocessor-i i kontrolluesit; postprocessor-i përkthen lëvizjet në formatin specifik të makinës.

## Testet e kryera pa SketchUp runtime

- Ruby syntax: PASS — root `main.rb`, Cabinet Studio main, CNC Studio main.
- JavaScript parse: PASS — Machining Studio dhe Machine Hub.
- ES5 compatibility token scan: PASS.
- CNC catalog: 96 profile, 0 profile me fushat bazë të munguar.
- CAM catalog: 16/16 programet e kërkuara prezent.
- Tool library: 42 vegla; 0 default operation me tool ID të munguar.
- Operation catalog: 39 lloje; përfshin Minifix, hinge, shelf holes, back groove, GOLA, LED, dado/rabbet, pocket/cutout, contour dhe radius.
- Static HTML bootstrap encode/decode: PASS për të dy dialogët.
- ZIP/RBZ integrity kontrollohet në dorëzim.

## Çfarë nuk po deklarohet si e testuar

Nuk ka provë runtime nga SketchUp në këtë mjedis dhe nuk ka test fizik në makinë. Prandaj nuk shënohen si të verifikuara formatet proprietare pa sample real të makinës/CAM-it. Për një profil konkret, sample i gjeneruar nga makina/CAM-i + vizatimi i pjesës + operacionet e njohura duhet të kalojnë në Template Learning/Postprocessor verification para se statusi të bëhet `machine_tested`.
