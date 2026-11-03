# AJ CNC Machining Studio PRO v1.6.3
## Fixed Drill Bank + ATC Magazine + Machine-realistic Live Simulator

### Qëllimi
Ky build ndan fizikisht dhe logjikisht dy sisteme që në CNC profesionale nuk janë e njëjta gjë:

1. **Fixed Drill Bank / Boring Head** — burgjitë/spindlat që rrinë të montuara në kokë dhe aktivizohen pa shkuar te magazina e veglave.
2. **ATC Tool Magazine** — veglat që merren vetëm kur procesi i kërkon, p.sh. HINGE Ø35 sipas konfigurimit, freza, compression, V-bit, etj.

### Çfarë u shtua
- Editor **KOKA / BURGIAT / ATC** direkt në CNC Studio.
- Konfigurimi ruhet për çdo `machine_id` me SketchUp preferences.
- Fixed spindle table: `spindle_id`, bank (`V_X`, `V_Y`, `V_SINGLE`, `H_X`, `H_Y`, `H_SINGLE`), rend/offset, tool ID, diametër, rol dhe ON/OFF.
- ATC table: slot real (`T01`, `T02`...), tool ID, diametër, lloj, rol dhe ON/OFF.
- Simulatori zgjedh **fixed drill head** vetëm kur diametri, orientimi dhe bank-u përputhen me operacionin.
- `SYSTEM32`, `SHELF_LINE` dhe `DRILL_PATTERN` mund të përdorin disa spindle njëkohësisht vetëm kur offset-et e spindle-ve përputhen me pitch-in e vrimave.
- Minifix face Ø15 mund të përdorë spindle vertikal fiks.
- Minifix edge Ø8 mund të përdorë spindle horizontal fiks.
- Hinge cup është i rutuar në ATC sipas kërkesës së këtij build-i; dy ose më shumë kupa me të njëjtën vegël përpunohen pa kthyer veglën në magazinë mes vrimave.
- Hinge plate Ø5 mund të përdorë kokën fikse kur ka spindle Ø5 kompatibil.
- ATC visualization tani lexon slotet e konfiguruara të makinës, jo një listë gjenerike.
- 3D simulatori shfaq edhe **FIXED DRILL BANK** dhe i highlight-on spindle-t aktivë.

### Sjellja e planifikuesit
Shembull me konfigurim tipik:

- VY1..VY5 = Ø5 me offset 32 mm -> System32 12 vrima = `5 + 5 + 2`.
- VC15 = Ø15 -> dy Minifix cam = i njëjti spindle, dy pozicione, pa ATC.
- HX8 = Ø8 -> Minifix edge = horizontal drill head, pa ATC.
- T01 = HINGE_35 -> ATC e merr një herë, shpon të gjitha kupat Ø35, pastaj e kthen.
- T02/T03/... -> freza/contour/groove sipas mapping-ut të magazinës.

### Kufizim i qëllimshëm
`BACK_GROOVE`/kanali i shpinës është operacion frezimi/slot/saw, jo vrimë. Ky build nuk e fut verbërisht në drill bank. Ai përdor ATC, përveç rastit kur në një fazë tjetër implementohet një **dedicated saw/aggregate unit** sipas konfigurimit real të makinës.

### Statusi i sigurisë
Presetet fillestare janë `STARTER_VERIFY_MACHINE` / `USER_CONFIGURED_UNVERIFIED`. Renditja reale, diametrat, spindle IDs, tool slots dhe postprocessori duhet të verifikohen me makinën/CAM-in konkret para përdorimit në prodhim.
