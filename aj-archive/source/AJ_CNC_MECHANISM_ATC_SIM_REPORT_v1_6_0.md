# AJ CNC Machining Studio PRO v1.6.0 — Mechanism Link + ATC Magazine Live Simulator

## Qëllimi
Ky build avancon v1.5.9 pa ndryshuar pjesët tjera të AJ STUDIO PRO. Ndryshimet funksionale janë të kufizuara te `aj_cnc_studio/main.rb` dhe `aj_cnc_studio/ui/index.html`.

## 1. Bagllamat lidhen me mekanizmin real të SketchUp
- CNC nuk hamendëson më anën e bagllamës në AUTO PLAN.
- Prioriteti i resolver-it është: `front.opening_side` → `hardware_config_json` → gjeometria `HardwareHinge` (`target_part`, `hinge_side`, `hardware_preset`).
- Fronti merr `HINGE_CUP`; vetëm ansorja reale e anës së menteshës merr `HINGE_PLATE`.
- Parametrat e kupës merren nga preset-i real i mekanizmit kur ekziston: diametri, thellësia, edge distance, top/bottom offsets dhe count.
- AUTO TOOL për `HINGE_CUP` zgjedh `HINGE_35`.
- Nëse fronti nuk ka mekanizëm/anë të regjistruar, sistemi jep warning dhe nuk shpik anën.
- Kur ndryshohet hapja majtas/djathtas dhe bëhet SYNC, operacionet e vjetra AUTO/SYNC të bagllamave pastrohen në të gjithë korpusin dhe rigjenerohen në anën e re. Operacionet manuale pa metadata AUTO/SYNC ruhen.

## 2. UI më e lehtë
- U shtua `MËNYRA E SHPEJTË` me Minifix, Vrima Raftesh, Kanal, GOLA dhe sinkronizim të bagllamave nga SketchUp.
- Paneli `Part Identity` tregon qartë nëse fronti është i lidhur me menteshë, anën e hapjes, preset-in, prodhuesin/modelin, numrin dhe burimin e metadata-s.
- Lista e pjesëve tregon badge `HINGE ←/→` kur ekziston lidhja me mekanizëm.
- AUTO PLAN ka `PREVIEW MENTESHAT` dhe `SYNC MENTESHAT` të ndara.

## 3. LIVE CNC + ATC Simulator
Simulatori ka tani tri komanda të ndara: `PLAY`, `PAUSE`, `STOP`.

Rrjedha vizuale e PLAY:
1. identifikon veglën e operacionit;
2. koka lëviz te magazina ATC;
3. kthen veglën e vjetër kur duhet;
4. merr veglën e re nga magazine;
5. lëviz te koordinata e punimit;
6. simulon CUT/DRILL;
7. tërheq veglën;
8. kalon vrimë-pas-vrime / operacion-pas-operacioni;
9. në fund e kthen veglën dhe kokën në HOME.

Në pamjen 3D shfaqen:
- gantry/koka CNC;
- spindle;
- vegla aktive;
- magazina ATC me slot-e;
- vegla e kërkuar e highlight-uar;
- faza aktuale e ciklit;
- tool ID, machine tool ID, procesi, vrima aktuale dhe thellësia.

`PAUSE` ruan fazën/pozicionin logjik dhe `PLAY` vazhdon prej aty. `STOP` e kthen simulatorin në READY.

## 4. Kufiri i simulatorit
Ky është simulator i avancuar vizual i AJ-CNC-IR/tool-change workflow. Nuk është simulim i certifikuar i kinematikës, collision envelope, pods/clamps ose PLC të një modeli specifik CNC pa Machine Profile/model të verifikuar. Programi final native i makinës ende kërkon postprocessor/sample të verifikuar për controller-in konkret.

## 5. Ruajtja e sistemit ekzistues
Krahasimi me RBZ v1.5.9 para shtimit të raportit tregon vetëm dy fajlla funksionalë të ndryshuar:
- `modules/armendi_cabinet_studio_pro/aj_cnc_studio/main.rb`
- `modules/armendi_cabinet_studio_pro/aj_cnc_studio/ui/index.html`

Pjesët tjera të AJ STUDIO PRO nuk janë modifikuar nga ky rebuild.
