# AJ CNC Machining Studio PRO v1.5.8

Ky build avancon v1.5.7 me fokus te paneli real, vizualizimi i proceseve, navigimi i pjesëve dhe simulimi.

## Çfarë u implementua

- **PANEL 2D + PROCESET**: vizaton panelin me dimensionet reale të BOM/Workplace dhe të gjitha operacionet CNC. Minifix paraqitet si ekscentrik/vrimë, hinge cup si kupë, kanalet si vija me gjerësi, GOLA/pocket si zona të frezuara dhe edge operations mbi skajin përkatës.
- **PANEL 3D + SIMULIM**: pamje izometrike me trashësinë reale të panelit. Operacionet TOP/BOTTOM dhe LEFT/RIGHT/FRONT/BACK paraqiten në faqen përkatëse.
- **PLAY PROCESIN**: simulimi ecën operacion pas operacioni. Burgjia/freza lëviz drejt panelit; drilling, groove dhe pocket shfaqen progresivisht. Ky është simulator i panelit/AJ-CNC-IR, jo pretendim për kinematikë të verifikuar të çdo CNC-je.
- **AUTO TOOL / MANUAL TOOL**: backend-i zgjedh veglën sipas tipit, diametrit/gjerësisë dhe familjes së operacionit. Përdoruesi mund ta kalojë në MANUAL dhe të caktojë veglën/ID-në reale të magazinës së makinës.
- **Navigim i pjesëve**: `PJESA PARA`, `PJESA TJETËR`, klikim në listë dhe `ZGJIDH NGA SKETCHUP`.
- **AUTO PLAN KORPUSI**: preview ose apply për vrima raftesh, Minifix, bagllama, kanal shpine dhe GOLA. Operacionet ruhen si `AUTO_PLAN_DRAFT`, mbeten të editueshme dhe kalojnë në të njëjtin validation/simulator.
- **Test package**: krijon pjesë prove 300×200×18 mm me drilling/groove/pocket. Gjeneron AJ-CNC-IR, DXF, CSV dhe generic ISO kur është i përshtatshëm. README e shënon qartë që kërkohet CAM/postprocessor + dry-run para makinës.
- **DXF për çdo faqe**: eksporti krijon `*_FACE_TOP.dxf`, `*_FACE_LEFT.dxf` etj. kur ka operacione në atë faqe dhe `FACE_DXF_MAP.csv`.

## Kufizim i rëndësishëm

Formate native/proprietare si MPR/MPRXE, CIX/BPP, HOP, PGM/PGMX, TPA etj. nuk gjenerohen si programe të gatshme vetëm nga prapashtesa. Ato vazhdojnë të kërkojnë postprocessor/template/sample real të verifikuar për modelin/controller-in konkret. Generic ISO është vetëm për profile kontrolluesish të konfiguruar dhe duhet verifikuar me dry-run/single-block.

## Testet e kryera në build

- Ruby syntax: PASS për të gjithë `.rb` në paketë.
- JavaScript syntax: PASS për `index.html` dhe `machines.html`.
- Katalogu: 96 CNC, 16 CAM, 42 tools, 39 machining operations.
- AUTO TOOL helper: PASS për drill, hinge cup, countersink, groove dhe cutout.
- AUTO POSITION: PASS për shelf line.
- AUTO PLAN: PASS për SideLeft/GOLA test role.
- DXF/CSV/generic ISO writer: PASS.
- Per-face DXF: PASS për TOP dhe LEFT.

Runtime real në SketchUp dhe test fizik në CNC nuk mund të deklarohen PASS pa u ekzekutuar në instalimin/makinën e përdoruesit.
