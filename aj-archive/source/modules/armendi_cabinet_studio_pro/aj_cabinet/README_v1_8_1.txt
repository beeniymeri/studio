AJ Cabinet Production System for SketchUp v1.8.1 — GOLA DRAWER SIDE NOTCH FIX
===============================================================================

Rregullimi kryesor:
- Korpuset GOLA me 2/3/4/5 sirtarë tani krijojnë hapjet reale në TË DY anësoret.
- Upper GOLA që prek skajin e sipërm nuk krijon më polygon vetë-kryqëzues.
- Çdo Central GOLA krijon notch të veçantë në lartësinë e vet.
- Radius, thellësia dhe lartësia e prerjes vazhdojnë sipas familjes së profilit.
- Nëse SketchUp nuk mund ta krijojë konturin, paneli ruan atributin gola_notch_error për diagnostikim; gabimi nuk fshihet më në heshtje.

Validim offline i bibliotekës:
- 1,646 modele GOLA horizontale
- 499 modele me disa rreshta frontesh/sirtarësh
- 1,428 notch-e në modelet multi-row
- 0 poligone të pavlefshme

Shembull regresioni:
G25-IB-600-720-3DR-ANTH
- 2 x Central GOLA notch
- 1 x Upper GOLA notch
- aplikohen në SideLeft dhe SideRight
