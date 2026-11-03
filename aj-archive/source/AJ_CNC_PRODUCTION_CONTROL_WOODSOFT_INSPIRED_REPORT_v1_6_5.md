# AJ STUDIO PRO v1.6.5 — CNC Production Control / Process Planner

## Qëllimi
Ky build avancon AJ CNC Machining Studio mbi v1.6.4 duke marrë **ide arkitekturore të dukshme** nga workflow-i i Woodsoft Nesting që u dha për analizë: data-control para nesting/export, standarde të qarta të proceseve, konfigurim të postprocessor/makinës, rend të operacioneve dhe paketë prodhimi të auditueshme.

## Çfarë u inspektua te Woodsoft
RBZ-ja përmban 144 module Ruby të enkriptuara `.rbe`; prandaj algoritmet e brendshme/proprietary nuk u dekompiluan dhe nuk u kopjuan. U inspektuan vetëm pjesët e lexueshme: UI HTML/JavaScript/CSS dhe manuali i përfshirë.

Nga workflow-i i dukshëm u identifikuan këto koncepte:
- konfigurim i postprocessor-it, veglave dhe proceseve para eksportit;
- Data Control për atributet e pjesëve dhe kontroll të layer-eve të punimit;
- layer/tag conventions me depth `Z`, diameter `D`, center/reference `C`;
- procese të ndara: face drilling, horizontal/side drilling, groove, pocket dhe profile-on;
- konfigurim të sistemit të koordinatave;
- konfigurim të rendit të operacioneve (external/internal cutting, slot top/bottom, pocket top/bottom, face drilling top/bottom, side drilling);
- parametra process-level si tool, radius compensation, entry/exit mode, feed, allowance/distance, Z reference, CW/CCW, milling step, slot-as-pocket, blind/through drill cycles dhe drill-speed profile;
- preview/result + export të CNC/labels/statistics/layout.

## Çfarë është implementuar në AJ v1.6.5

### 1. PRODUCTION CONTROL i ri
Buton i ri në CNC Studio: **PRODUCTION CONTROL**.

Katër seksione:
1. **DATA CONTROL** — kontrollon për çdo panel: korpus/pozicion, Part ID, barcode, material/decor, dimensione, sasi, numër operacionesh aktive/të përjashtuara, errors/warnings.
2. **MACHINE PROCESS** — profil i ruajtur veç për çdo CNC.
3. **PROCESS QUEUE** — radha reale e operacioneve, me source X/Y dhe machine X/Y, unit-in e makinës, tool dhe machine-tool ID.
4. **LAYER / PROCESS MAP** — auditon tag/layer-et e punimit dhe njeh standardin AJ plus compatibility aliases të dukshme nga ABF.

### 2. Machine Process Profile për çdo CNC
Profili ruhet me `Sketchup.write_default` sipas `machine_id`.

Ka:
- coordinate system: `X+Y+`, `X+Y-`, `X-Y+`, `X-Y-`;
- origin corner: lower-left/right, upper-left/right;
- rotacion 0/90/180/270;
- mirror X/Y;
- operation groups të aktivizueshme/çaktivizueshme;
- order për çdo process group;
- AUTO/MANUAL tool + Machine Tool ID;
- radius compensation: auto outside/inside, left/right/center;
- entry/exit: machine default, vertical, tangential, side;
- CW/CCW/AUTO;
- feed mode: Tool Recipe / Machine Default / Manual;
- Feed, Plunge, RPM override;
- allowance, Z offset, milling step %;
- slot-as-pocket;
- blind/through drill cycle;
- drill-speed mode;
- drill→pocket threshold.

Vlerat e feed/RPM nuk falsifikohen si universale: default është `TOOL_RECIPE` / `MACHINE_DEFAULT` derisa receta reale të konfigurohet.

### 3. Rendi industrial i proceseve
11 process groups:
- External Cutting
- Internal Cutting
- Slot TOP
- Slot BOTTOM
- Pocket TOP
- Pocket BOTTOM
- Face Drilling TOP
- Face Drilling BOTTOM
- Side Drilling
- Front CNC / Decor
- Other / Custom

Operacionet AJ-CNC-IR nuk fshihen kur një process group çaktivizohet. Ato mbeten në dizajn, por përjashtohen nga output-i i atij Machine Process Profile.

### 4. Machine Unit routing
Process Queue tregon edhe njësinë që pritet ta kryejë operacionin:
- `FIXED_DRILL_HEAD`
- `FIXED_HORIZONTAL_HEAD`
- `ATC_HINGE`
- `ATC_DRILL`
- `ATC_ROUTER`
- `ATC_OR_HORIZONTAL_AGGREGATE`

Kjo lidhet me konfigurimin ekzistues **Fixed Drill Head + ATC Magazine**. Pra Ø5 System32 mund të qëndrojë në kokën fikse, horizontal Ø8 mund të përdorë head horizontal, kurse Hinge Ø35 mund të vijë nga ATC sipas rregullit të makinës.

### 5. Layer / process compatibility audit
Parser-i njeh, mes tjerash:
- `AJCNC-DRILL-Z11-D8`
- `AJCNC-DSIDE-Z8-D5-C9`
- `AJCNC-GROOVE-Z7`
- `AJCNC-POCKET-Z5`
- `AJCNC-PROFILE_ON-Z18`
- alias `ABF-Z11-D8`
- alias `ABF-DSIDE-Z8`
- alias `ABF_GROOVE-Z7`
- alias `POCKET_PROFILE-Z5`
- alias `ABF_Profile_On-Z18`

Ky build bën **audit/mapping recognition**. Nuk shpik gjeometri CNC vetëm nga një emër layer-i kur baza lokale e panelit/curve geometry nuk është e provuar.

### 6. PRE-FLIGHT tani bllokon eksportin kritik
Para paketës CNC kontrollohen:
- dimensionet;
- Part ID / Barcode;
- operacionet aktive;
- validimi ekzistues i çdo operacioni për makinën;
- process groups të çaktivizuara;
- materialet si warning;
- layer/process anomalies si warning.

Nëse ka error kritik, eksporti ndalet dhe përdoruesi udhëzohet te PRODUCTION CONTROL.

### 7. Production Profile ndikon output-in real
Për DXF/CSV/generic ISO:
- operacionet filtrohen sipas ON/OFF;
- renditen sipas process-order;
- MANUAL tool override ruhet në operation copy për output;
- dizajni/AJ-CNC-IR origjinal nuk modifikohet.

Native MPR/MPRXE/CIX/HOP/PGM/PGMX etj. vazhdojnë të kërkojnë adapter/postprocessor të verifikuar; nuk gjenerohet fajll i rremë vetëm duke ndryshuar extension-in.

### 8. Paketa e eksportit është zgjeruar
Çdo export tani shton:
- `AJ_CNC_MACHINE_PROCESS_PROFILE.json`
- `AJ_CNC_PREFLIGHT.csv`
- `AJ_CNC_PROCESS_QUEUE.csv`
- `AJ_CNC_LAYER_AUDIT.csv`
- `AJ_CNC_PART_ATTRIBUTES.csv`
- plus manifest, barcode map, face DXF map, setup sheet, AJ-CNC-IR, DXF dhe output-in e zgjedhur.

## Çfarë nuk u kopjua
- asnjë `.rbe`, JavaScript, CSS, asset apo postprocessor i Woodsoft nuk u fut në AJ Studio;
- asnjë format proprietary nuk u reverse-engineerua nga kod i enkriptuar;
- nuk u pretendua machine-ready native output pa sample/postprocessor të verifikuar.

## Validimi i këtij build-i
- 57/57 Ruby files: syntax PASS;
- CNC Studio JavaScript: syntax PASS;
- process profile schema: PASS;
- 6/6 shembuj layer/process parser: PASS;
- Fixed vertical head routing: PASS;
- Fixed horizontal head routing: PASS;
- Hinge Ø35 → ATC routing: PASS;
- process ON/OFF filtering: PASS;
- manual tool override: PASS;
- process ordering: PASS;
- coordinate origin/sign transform: PASS;
- 5 production-control output files: PASS.

## Kufiri që kërkon provë reale
Runtime-i brenda SketchUp-it me modelet konkrete të klientit dhe output-i native i një CNC-je fizike duhen verifikuar në SketchUp/CAM/controller real. Testet statike nuk zëvendësojnë dry-run / single-block / test-piece në makinë.
