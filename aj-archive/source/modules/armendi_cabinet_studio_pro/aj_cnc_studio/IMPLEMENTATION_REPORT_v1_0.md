# AJ STUDIO PRO v1.5.4 — AJ CNC Machining Studio PRO

## Çfarë u implementua

U shtua një editor i veçantë **AJ CNC MACHINING STUDIO PRO** i integruar direkt në AJ STUDIO PRO. Moduli përdor pjesët reale të modelit dhe ruan operacionet si **AJ-CNC-IR** në entitetin real të panelit, në vend që të krijojë një sistem paralel.

### Identiteti dhe barkodi

- Çdo pjesë merr një `Part ID` persistent.
- Përdoret sistemi ekzistues Code 128 `panel_barcode_id` i AJ Cabinet.
- Barkodi bazë dhe barkodi për çdo kopje fizike lidhen me të njëjtën pjesë dhe me operacionet CNC.
- Scan-i i barkodit e gjen pjesën në projektin aktual dhe e hap si pjesë aktive në editor.
- Eksporti krijon `BARCODE_CNC_MAP.csv`, ku çdo barkod lidhet me `Part ID`, kodin e pjesës, kopjen, profilin e makinës, AJ-CNC-IR dhe DXF.

### Editor machining

Operacionet e implementuara:

- DRILL
- SHELF_LINE
- MINIFIX_CAM
- MINIFIX_DOWEL
- HINGE_CUP
- HINGE_PLATE
- GROOVE
- POCKET
- CONTOUR

Parametrat ruhen me `operation_id`, `feature_id`, `part_id`, faqe, X/Y, thellësi, diametër/gjerësi, pattern count/pitch, makinë dhe CAM bridge.

### Simulator

U shtua simulatori 2D/IR me:

- pamje të panelit sipas dimensioneve reale;
- vizualizim të vrimave, kanaleve dhe pocket-eve;
- listim të operacioneve edge;
- timeline të operacioneve;
- PLAY/STOP dhe step-by-step;
- highlight të operacionit aktiv;
- validim sipas profilit të makinës.

Ky simulator është me qëllim **simulator i AJ-CNC-IR / procesit**. Nuk pretendohet si simulator i plotë kinematik i makinës pa modelin real të makinës, holder-at, kapëset/pods dhe parser/postprocessor të verifikuar.

### Machine Profiles dhe CAM bridge

U shtuan 17 profile bazë/bridge për Universal, Biesse, Homag/Weeke, SCM/Morbidelli, Holz-Her, Format4/Felder, Masterwood, IMA, AES, KDT, Nanxing, Blue Elephant, Anderson, Thermwood, MultiCam dhe Custom.

CAM bridge selector përfshin bSolid, woodWOP, Maestro CNC, Maestro Lab, CAMPUS, NC-HOPS, ALPHACAM, CABINET VISION, SWOOD CAM, woodLAB CAM dhe familjen Vectric.

Profilet që nuk janë testuar fizikisht shënohen si `bridge` ose `draft`. Program native i kontrollorit nuk fabrikohet vetëm nga emri/prapashtesa.

### Validation

Kontrollet e implementuara:

- vrimë jashtë pjesës;
- diametër invalid;
- thellësi invalid;
- thellësi më e madhe se trashësia për TOP/BOTTOM;
- kanal/pocket jashtë panelit;
- faqe që profili i makinës nuk e mbështet;
- lloj operacioni që profili nuk e deklaron;
- paralajmërim kur profili i makinës nuk është machine-tested;
- paralajmërim kur Minifix/hinge preset është demonstrativ dhe jo recetë e verifikuar nga katalogu real.

Eksporti bllokohet nëse ka gabime kritike.

### Eksporti CNC Job

Paketa gjeneron:

- `AJ_CNC_JOB_MANIFEST.json`
- një `*.ajcnc.json` për çdo pjesë
- një `*.dxf` neutral për çdo pjesë
- `BARCODE_CNC_MAP.csv`
- `SETUP_SHEET.html`
- `MANIFEST_SHA256.txt`

DXF përmban panel outline dhe layer-a sipas operacionit për TOP/BOTTOM. Operacionet edge ruhen në AJ-CNC-IR dhe setup sheet, sepse përkthimi i tyre në programin native varet nga controller/postprocessor-i konkret.

## Integrimi në sistem

U prekën vetëm 3 fajlla ekzistues:

1. `main.rb`
2. `modules/armendi_cabinet_studio_pro/main.rb`
3. `modules/armendi_cabinet_studio_pro/aj_cabinet/main.rb`

U shtua moduli i ri `modules/armendi_cabinet_studio_pro/aj_cnc_studio/`.

Cut List tani bashkon operacionet AJ-CNC-IR nga entiteti real, prandaj barcode/etiketa/raporti dhe CNC Studio vazhdojnë me të njëjtin identitet të pjesës.

## Testet e kryera

- Ruby syntax: PASS për root main, Cabinet main, AJ Cabinet engine dhe modulin CNC.
- JavaScript syntax: PASS.
- UI/Ruby callback parity: PASS.
- Launcher/menu/toolbar integration: PASS.
- Cut List CNC merge: PASS.
- Barcode integration: PASS.
- Export manifest/DXF/CSV/setup-sheet presence: PASS.
- Pure logic tests për drilling pattern, out-of-bounds dhe depth validation: PASS.
- Asnjë fajll origjinal nuk mungon.
- Vetëm 3 fajlla origjinalë janë ndryshuar me qëllim.

## Kufizim i verifikimit

Nuk ka SketchUp runtime në këtë container, prandaj **HtmlDialog + operacionet reale mbi një model SKP duhet të bëjnë smoke-test brenda SketchUp** para përdorimit në prodhim. Po ashtu, programet native MPR/MPRXE/CIX/HOP/NC/etc. nuk janë deklaruar si të gatshme pa sample/postprocessor të verifikuar për makinën dhe controller-in konkret.
