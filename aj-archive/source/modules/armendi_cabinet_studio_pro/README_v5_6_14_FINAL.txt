ARMENDI CABINET STUDIO PRO v5.6.14

STRUCTURE EDITOR PHYSICAL FIX
- Editor i veçantë TAVAN / FUND / TRAVERSË mbetet i thjeshtë.
- APLIKO prek vetëm panelin e zgjedhur; anësoret janë vetëm referencë.
- Motori i vjetër i resize-it lokal u zëvendësua me resize fizik sipas bounds të prindit.
- FUND/TAVAN/TRAVERSË detyrohen të arrijnë koordinatat reale mes/jashtë anësoreve.
- Pas aplikimit bëhet kontroll fizik me tolerancë 0.25 mm.
- Nëse paneli nuk arrin targetin, operacioni anulohet dhe UI raporton NUK U APLIKUA.
- Selektimet ruhen edhe kur root component bëhet Unique, duke u remap-uar me kod/emër/index.
- Cut List override sinkronizohet me dimensionin fizik final.

Shënim: testimi real runtime në SketchUp duhet kryer në SketchUp; ky build është validuar statikisht.
