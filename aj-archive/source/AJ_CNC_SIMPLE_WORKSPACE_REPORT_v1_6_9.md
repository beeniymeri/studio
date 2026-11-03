# AJ STUDIO PRO v1.6.9 — CNC SIMPLE WORKSPACE

## Qëllimi
Ky build nuk shton një shtresë tjetër kompleksiteti. Qëllimi është e kundërta: CNC Studio hapet në një workflow të thjeshtë, të ngjashëm me filozofinë e woodWOP / Maestro lab / bSolid / Aspire / TrunCAD:

**PJESA → PUNIMI → POZICIONI → SIMULIMI → EKSPORTI**

Funksionet industriale të avancuara nuk janë hequr; ato kalojnë pas butonit **AVANCUAR**.

## Parimet e studiuara
- **woodWOP 9**: grafikë e madhe qendrore, navigim më i shpejtë, fokus te punimi, macro/process i zgjedhshëm me një klik.
- **Maestro lab**: workpiece preview i madh, apps/macros, simulim toolpath dhe program generation me pak hapa.
- **bSolid**: 3D CAD/CAM, planning në pak klikime, simulim para prodhimit.
- **Vectric Aspire**: design/toolpath → preview → post-process; konfigurimi i makinës është i ndarë nga puna e përditshme.
- **TrunCAD**: interface i qartë, drag-and-drop, production data/CNC export me workflow të integruar; postprocessor setup mbetet specifik për makinën.

## UI e re — default SIMPLE MODE
### Majtas
Vetëm **Korpusi / Pjesët** nga SketchUp Workplace.

### Qendra
Zona më e madhe mbetet CAD-i:
- KORPUS 3D
- PANEL 2D
- SIMULIM 3D

### Djathtas brenda workspace-it
Vetëm proceset e përdorura shpesh:
- Minifix
- System 32 / vrima raftesh
- Mentesha
- Kanal shpina
- GOLA
- Front CNC
- Pocket
- Cutout
- Auto Korpus

### Machine / Output
Në Simple Mode duken vetëm:
- makina CNC
- formati i output-it

CAM bridge, postprocessor lab, production control, head setup, barcode audit dhe parametrat e thellë janë te **AVANCUAR**.

## Minifix i thjeshtuar
Kliko **MINIFIX**:
1. Zgjidh panelin çift.
2. Zgjidh recetën/hardware.
3. APLIKO AUTO ose VENDOS ME MAUS.

Parametrat teknikë B, Ø, face/edge override dhe thellësitë ruhen, por janë të fshehura në Simple Mode dhe shfaqen te Advanced.

## System 32
Butoni **VRIMA RAFTESH 32** përdor Smart System32 në të dy ansoret me parametrat e ruajtur/default. Për ndryshim të pitch/offset/start/end përdoret Advanced.

## Menteshat
Butoni **MENTESHA** përdor mekanizmin e aplikuar në SketchUp dhe `opening_side`; nuk kërkon që përdoruesi të programojë anën nga zero.

## Auto Korpus
Një buton i vetëm për planin automatik të korpusit. Operacionet e krijuara mbeten të editueshme.

## Advanced Mode
Butoni **AVANCUAR** rikthen:
- të gjitha operacionet
- Production Control
- Postprocessor Learning Lab
- CNC Machine Hub
- test package/export project
- Auto Plan i detajuar
- System32 parametrik
- Part Identity / Barcode
- Machine Head / Fixed Drill Bank / ATC setup

## Çfarë nuk u ndryshua
Nuk u fshi asnjë nga mekanizmat ekzistues të AJ-CNC-IR, Minifix 3/3, edge drilling, simulatori, machine profiles, postprocessor learning, production control ose export pipeline.

## Kufizime të verifikimit
- Ruby syntax është testuar statikisht.
- JavaScript syntax është testuar me Node.
- HTML është kontrolluar për duplicate IDs.
- Runtime real në SketchUp dhe program native në CNC fizike kërkon test në instalimin e përdoruesit dhe me postprocessor të verifikuar për makinën konkrete.
