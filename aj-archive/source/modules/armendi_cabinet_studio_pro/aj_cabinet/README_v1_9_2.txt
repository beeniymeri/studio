AJ Cabinet Production System for SketchUp v1.9.2

KORRIGJIM KRITIK
- Standard unik i boshtit: X = gjerësi, Y = thellësi, Z = lartësi.
- Biblioteka historike GOLA (X=thellësi/Y=gjerësi) normalizohet gjatë krijimit, pa ndryshuar raportin GOLA/front/anësore.
- GOLA assembly normalizohet me të njëjtin transformim si trupi i korpusit.
- Modelet referencë SKP normalizohen vetëm kur bbox tregon bosht legacy.
- Dorezat: 50 modele në data/handles.json.
- Dorezat krijohen si komponentë realë SketchUp dhe kontrollohet nëse kanë gjeometri të dukshme; fallback krijohet kur duhet.
- Dorezat mbeten hardware dhe përjashtohen nga nesting.

TESTO NË SKETCHUP
1. G25-BZ-300-1D-ANOD. Fronti duhet të jetë në Y negativ dhe gjerësia në X.
2. Një korpus GOLA me 3 sirtarë. Profilet duhet të shkojnë përgjatë X dhe notch-et në anësore përgjatë Y/Z.
3. HDL-H03-DR-600-3F dhe një korpus normal 1 derë me Doreza=Me doreza.
