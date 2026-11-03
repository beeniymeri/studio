ARMENDI CABINET STUDIO PRO v5.6.23
CNC COLOR SYNC + DYNAMIC SHELVES / KANTIM FIX

1) CNC FRONT — NGJYRA E GROOVE
- U hoq materiali artificial kafe "AJ CNC Groove Shadow".
- Groove/frezimi CNC merr materialin real të ballinës së derës: face material, instance material ose materiali dominant i frontit nested.
- Nëse ngjyra/materiali i derës ndryshohet më pas, Material Editor e aplikon në gjithë frontin, përfshirë sipërfaqet e frezuara.
- Gjeometria e frezimit mbetet fizike; dallimi vizual vjen nga thellësia/drita, jo nga një ngjyrë kafe e detyruar.

2) RAFTE DINAMIKE — MATERIALI
- Raftet e reja marrin automatikisht materialin/teksturën reale të korpusit (BODY), me prioritet SideLeft/SideRight/Bottom/Top.
- Metadata e materialit/dekorit merret nga role_materials_json / BODY dhe ruhet në çdo raft.
- Override individual i materialit të raftit vazhdon të ruhet.

3) RAFTE DINAMIKE — GJERËSIA
- Gjerësia e raftit nuk kopjohet verbërisht.
- Motori mat faqen e brendshme të SideLeft dhe SideRight dhe rindërton raftin në atë hapësirë.
- Ruhet clearance standard i bibliotekës AJ: 1 mm total në gjerësi (0.5 mm secila anë).
- Thellësia ruan clearance-in e projektuar 10 mm.
- Audit i databazës: 2,655 raste catalog + 7,819 raste GOLA = 10,474 raste; të gjitha përdorin 1 mm clearance anësor dhe 10 mm clearance në thellësi.

4) KANTIMI I RAFTEVE
- Raftet dinamike nuk bashkohen më në një rresht me quantity=N.
- Në Editor Kantimi paraqiten individualisht: AJ-SHELF-01, AJ-SHELF-02, AJ-SHELF-03 ... sipas numrit real të rafteve.
- Çdo raft ka edge_json / override të vetin dhe mund të marrë kantim veçmas.
- Pas rebuild-it, kantimi individual ruhet dhe aplikohet përsëri në raftin përkatës.

Shënim testimi:
SketchUp runtime nuk është i disponueshëm në ambientin e paketimit. U kryen kontrolle statike Ruby/JSON/JavaScript dhe audit i të dhënave të rafteve.
