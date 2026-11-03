ARMENDI CABINET STUDIO PRO v5.6.29 — BACK PANEL GROOVE CALCULATOR

- Edito Dimensionet: Shpina ka PA KANAL / ME KANAL.
- PA KANAL: shpina llogaritet me dimensionin e jashtëm të korpusit.
- ME KANAL: përdoruesi cakton thellësinë e kanalit në mm.
- Dimensioni i shpinës llogaritet nga hapësira reale mes anësoreve/fundit/tavanit + 2 x thellësia e kanalit.
- Thellësia kufizohet sipas trashësisë reale të panelit që të mos kalojë trupin.
- Gjeometria e shpinës përditësohet në X/Z; trashësia/materiali i shpinës nuk ndryshohen nga ky opsion.
- Cut List/BOM ruan dimensionin e ri të shpinës.
- SideLeft/SideRight/Bottom/Top marrin operacion BACK_GROOVE me depth/width për raportet CNC/prodhim.
- Ndërrimi nga ME KANAL në PA KANAL heq operacionet BACK_GROOVE të gjeneruara automatikisht.

Kontrolle statike:
- Ruby syntax: 0 errors
- JSON parse: 0 errors
- JavaScript syntax: 0 errors
- Regression: 3,536 catalog + 4,484 GOLA cabinets with backs; 160,400 formula cases across panel 16/18/19/22 and groove 4/6/8/10/12 mm; 0 invalid dimensions.

Shënim: SketchUp runtime nuk është i disponueshëm në këtë ambient.
