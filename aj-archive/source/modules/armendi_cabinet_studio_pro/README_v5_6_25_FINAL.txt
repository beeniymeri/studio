ARMENDI CABINET STUDIO PRO v5.6.25
LINKED TAVAN / FUND CONSTRUCTION ENGINE
Build: 2026-08-29

Rregullimi kryesor:
- Editori Tavan/Fund nuk ndryshon më vetëm panelin horizontal.
- Kur FUNDI kalon MES ANËSOREVE, anësoret zgjaten poshtë sa trashësia e Fundit.
- Kur FUNDI kalon NËN ANËSORET, anësoret shkurtohen poshtë sa trashësia e Fundit.
- Kur TAVANI kalon MES ANËSOREVE, anësoret zgjaten lart sa trashësia e Tavanit.
- Kur TAVANI kalon MBI ANËSORET, anësoret shkurtohen lart sa trashësia e Tavanit.
- Në të gjitha kombinimet lartësia e jashtme e korpusit mbetet fikse.
- Dera dhe Shpina nuk transformohen nga ky editor.
- Trashësitë e Tavanit/Fundit lexohen nga gjeometria reale, jo hard-code 18 mm.
- Cut List / production part_overrides sinkronizohen për anësoret, Tavanin dhe Fundin.
- Gjendja e editorit ruhet edhe në top_layout/bottom_layout që SMART RESIZE ta respektojë.
- Traversa vazhdon të ndryshojë vetëm gjerësinë dhe nuk prek anësoret.

Shembull H=720 mm, Tavan=18 mm, Fund=18 mm:
- MES + MES: anësoret = 720 mm
- NËN + MES: anësoret = 702 mm
- MES + MBI: anësoret = 702 mm
- NËN + MBI: anësoret = 684 mm

Shënim testimi:
SketchUp runtime nuk është i disponueshëm në ambientin e paketimit. Janë bërë kontrolle statike Ruby/JSON/JavaScript dhe regresion matematikor i 4 kombinimeve konstruktive.
