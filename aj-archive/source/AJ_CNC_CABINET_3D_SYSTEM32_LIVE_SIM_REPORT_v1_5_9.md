# AJ CNC Machining Studio PRO v1.5.9 — Cabinet 3D CAD / Smart System32 / Live Drill Simulator

## Çfarë u ndryshua realisht

Ky build avancon editorin CNC mbi v1.5.8 me fokus te kufizimet e raportuara: pamja e korpusit, zgjedhja e pjesëve, System 32 në të dy ansoret dhe simulimi LIVE i burgjisë.

### 1. Korpusi real nga SketchUp Workplace në CNC CAD 3D
- CNC payload merr `cabinet_scene` nga instancat reale të Workplace.
- Për çdo panel përdoren transformimet në world/model coordinates.
- Për Group/Component real nxirren konturet e faqeve (`polygons`) deri në 240 poligone/panel, që radius/custom geometry të mos reduktohet vetëm në box.
- Kur mesh nuk mund të nxirret, mbetet transformed bounding-box fallback që editori të mos mbetet bosh.
- Viewer-i ka orbit, pan, zoom, ISO/FRONT/TOP/RIGHT, FIT, EXPLODE dhe click-to-select.
- Zgjedhja në 3D lidhet me të njëjtin `pid + code` që përdor Part ID/Barcode/AJ-CNC-IR.

### 2. SMART SYSTEM 32 — dy ansoret
- Gjen dy panelet anësore nga role/name/code dhe ka fallback konservativ vetëm kur dy panele përputhen dimensionalisht.
- Krijon FRONT + REAR row në secilën ansore me të njëjtin `pair_id`.
- Formula: `N = floor((L - start - end) / pitch) + 1`; pitch nuk ndryshohet fshehurazi.
- Faqja e brendshme TOP/BOTTOM llogaritet duke krahasuar dy faqet e trashësisë në world coordinates me qendrën e korpusit (`WORLD_CABINET_CENTER`).
- Parametrat edge offset, pitch, start, end, Ø dhe depth kanë Preview dhe Apply.
- Re-Apply zëvendëson vetëm rreshtat Smart System32 të këtij moduli.

### 3. LIVE drill simulator
- PLAY kalon operacion pas operacioni dhe, për DRILL/System32, vrimë pas vrime.
- `simPointIndex` mban vrimën aktive; burgjia vizuale afrohet dhe futet vetëm te vrima aktive.
- Ka Pause, Previous Step, Next Step dhe 0.5x / 1x / 2x / 4x.
- HUD tregon operacionin, vrimën `n/total`, veglën, Machine Tool ID dhe thellësinë.
- Play nga Cabinet view kalon automatikisht në panel 3D simulator.

### 4. Auto Tool
- Auto Tool cakton veglën sipas llojit/diametrit/gjerësisë së operacionit.
- System32 Ø5 synon drill Ø5 kur ekziston në Tool Library.
- Manual Tool dhe Machine Tool ID mbeten të editueshme për mapping real të CNC-së.

### 5. Parime të studiuara nga programet profesionale
- TrunCAD: model 3D i lidhur me prodhimin/CNC dhe rrjedhë design → production.
- Vectric Aspire: 2D/3D toolpath preview, Draw Tool dhe playback/step-by-step.
- Biesse bSolid: CAD/CAM 3D, machining simulation dhe virtual prototyping.
- IronCAD: manipulim i drejtpërdrejtë 3D, orbit/pan/zoom dhe selection i pjesëve/assemblies.

Këto janë përdorur si modele UX/arkitekture; nuk kopjohet kod apo format proprietar.

## Kontrollet statike
- Ruby: 57 fajlla `.rb` — syntax PASS.
- CNC Studio JavaScript — syntax PASS.
- CNC Machine Hub JavaScript — syntax PASS.
- Katalog: 96 machine profiles, 16 CAM programs, 42 tools, 39 operation types.
- Test System32 720 × 560 × 18 mm: 19 vrima/rresht × 2 rreshta × 2 ansore = 76 vrima.
- Static feature checks: 14/14 PASS.

## Kufizime që nuk po i deklaroj si të testuara
- SketchUp GUI/runtime nuk mund të ekzekutohet këtu; orbit/selection duhet verifikuar në modelin real.
- Simulatori është simulator vizual i AJ-CNC-IR/tool process, jo digital twin kinematik i një modeli specifik CNC pa modelin e makinës/holder/clamps.
- Formatet native proprietare nuk janë “machine-ready” pa sample/postprocessor të verifikuar për controller-in konkret.
