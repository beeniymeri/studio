AJ Cabinet Production System for SketchUp v3.0.1
=================================================

FIX DOREZAT — POZICIONIM I SAKTË NGA SKAJI

- Kur Pozicioni = Majtas:
  * "Nga skaji i majtë deri te fillimi i dorezës (mm)"
  * "Gjatësia e dorezës (mm)"
- Kur Pozicioni = Djathtas:
  * distanca matet nga skaji i djathtë deri te fillimi i dorezës
  * gjatësia kontrollohet veçmas
- Distanca lejon 0–2000 mm (me kufizim final brenda frontit).
- Nuk kufizohet më artificialisht në 180 mm ose gjysmën e derës.
- Për dorezat vertikale, offset-i matet deri te skaji i jashtëm i dorezës.
- Fushat dinamike funksionojnë në Katalog, Editor dhe Quick Editor.
- Vlera 0 mm ruhet si 0 mm dhe nuk zëvendësohet më automatikisht me 45 mm.

Shembull:
Pozicioni = Majtas
Distanca = 60 mm
Gjatësia = 320 mm
=> doreza fillon 60 mm nga skaji i majtë dhe ka gjatësi 320 mm.
