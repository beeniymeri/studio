# AJ STUDIO PRO — CNC Process Planner + Multi-Bore Live Simulator v1.6.2

## Qëllimi
Ky build ndryshon simulatorin nga animim linear "një vrimë = një marrje vegle" në planifikim të proceseve sipas njësisë reale të punës: boring head, horizontal head/aggregate dhe ATC spindle. Vegla/koka mbetet aktive për ciklet e njëpasnjëshme që përdorin të njëjtën njësi dhe të njëjtën vegël.

## Hulumtimi i përdorur
- Biesse Rover K FT / BH10: 10 spindla vertikale të pavarura, 5 në X + 5 në Y, pitch 32 mm, për shpime single dhe multiple.
- Kit-i horizontal i BH10 (BH17L-style në Rover K FT): mundëson shpime në katër anët vertikale; dokumentacioni i gjetur përshkruan 3 spindla horizontalë double-outlet, 2 të orientuar në X dhe 1 në Y.
- Biesse bSolid: simulim të operacioneve, virtual prototyping dhe kontroll paraprak të përpunimit.
- Häfele Minifix 15: housing Ø15 mm; vrima e bolt-it ndryshon sipas bolt-it (5/7/8 mm), prandaj sistemi nuk duhet të përdorë një diametër universal.
- Blum: shumë sisteme hinge përdorin cup Ø35 mm, por thellësia/pattern-i duhet të vijë nga preset-i konkret i mekanizmit.

## Ndryshimet në v1.6.2

### 1. Boring-head presets
Shtuar:
- SINGLE — një spindle, pa multi-bore.
- BIESSE_BH10 — 5 X + 5 Y, pitch 32 mm, multi-bore.
- BIESSE_BH17L — BH10 + horizontal kit / 32 mm; horizontal outlets të modeluara për simulim.
- GENERIC_5X32 — preset i personalizueshëm për simulim.

Preset-et janë SIMULATION/PLANNING profiles dhe duhet të verifikohen me konfigurimin fizik të makinës së klientit.

### 2. System 32 / Shelf line
Për operacion SYSTEM32/SHELF_LINE me Ø5 dhe pitch 32 mm:
- në BH10/BH17L sistemi përdor boring head;
- planifikon deri në 5 vrima në të njëjtin cikël;
- 12 vrima => 5 + 5 + 2;
- nuk shkon në magazinë mes këtyre cikleve;
- simulatori tregon disa spindla njëkohësisht dhe badge `5 VRIMA NJËKOHËSISHT`.

Multi-bore nuk aktivizohet për diameter/pitch tjetër pa konfigurim të përputhshëm.

### 3. Bagllamat
HINGE_CUP përdor ATC spindle / veglën e mekanizmit (p.sh. HINGE_35 kur preset-i e kërkon).
Vegla merret një herë dhe përdoret për të gjitha kupat e njëpasnjëshme me të njëjtën vegël. Vetëm kur procesi tjetër kërkon vegël/njësi tjetër bëhet return/change.

### 4. Minifix
Procesi ndahet në operacione reale:
- housing/cam në faqen e panelit — p.sh. Ø15 vetëm kur preset-i Minifix e kërkon;
- bolt/dowel/edge hole në edge — diametri sipas hardware preset-it.

Në BH10 pa kit horizontal, edge operation paraqitet si horizontal aggregate/ATC simulation. Në BH17L preset përdoret HORIZONTAL_HEAD. Asnjë nga këto nuk pretendon se makina konkrete ka atë konfigurim pa verifikim.

### 5. Persistent tool/head scheduling
Planner-i ndërton cikle dhe minimizon ndërrimet:
- boring head mbetet aktiv për ciklet që përdorin të njëjtin drill;
- ATC tool mbetet në spindle për të gjitha operacionet konsekutive me të njëjtën vegël;
- horizontal head mbetet aktiv për grupin e edge drillings;
- ndryshimi i njësisë/veglës aktivizon return/pick/select vetëm kur duhet.

### 6. LIVE simulator
Gjendjet e animuara:
- TOOL RETURN
- TOOL PICK
- HEAD SELECT
- MOVE
- CUT
- RETRACT
- HOME

Kontrollet:
- PLAY LIVE
- PAUSE
- STOP
- STEP para/prapa
- 0.5x / 1x / 2x / 4x
- AUTO DRILL HEAD
- OPTIMIZE TOOL

Për multi-bore 3D rig vizaton disa spindla që zbresin bashkë. Për edge drilling vizaton orientimin horizontal.

## Kufizime të qëllimshme
- Layout-i real i spindlave, slotet dhe tool IDs duhet të merren nga makina reale.
- Simulatori nuk është collision-certified digital twin pa modelin e makinës, clamps/pods, holders dhe kinematikën konkrete.
- Native Biesse/HOMAG/SCM/Holz-Her output nuk bëhet i sigurt vetëm nga simulatori; Postprocessor Learning/Validation mbetet hap më vete.
- Feed/RPM dhe depth nuk vendosen universalisht; duhet të vijnë nga tool/material/machine recipes të verifikuara.
