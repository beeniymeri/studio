ARMENDI CABINET STUDIO PRO v5.5.2 — NESTING MATERIAL GROUP FIX

Korrigjim kritik i optimizimit:
- Pjesët nuk ndahen më në pllaka të veçanta vetëm sepse SketchUp u ka krijuar emra të ndryshëm materiali për role të ndryshme.
- Identiteti fizik i materialit për Nesting është: substrat + finish real (texture path kur ka teksturë, përndryshe ngjyra RGB) + trashësi.
- Të gjitha pjesët e të njëjtit material/finish/trashësi futen në NJË grup optimizimi dhe motori i shpërndan në numrin minimal të pllakave që lejon gjeometria/kerf/trim/fibra.
- Materialet me tekstura të ndryshme nuk bashkohen edhe nëse ngjyra bazë e SketchUp është e njëjtë.
- Materialet solid me të njëjtën ngjyrë bashkohen edhe kur emrat e brendshëm AJ_BODY/AJ_SHELF/AJ_TOP janë të ndryshëm.
- Filtri i materialit përdor të njëjtin identitet fizik si optimizer-i.
- Raportet e materialeve/BOM janë sinkronizuar me të njëjtin grupim fizik.

Referenca e sjelljes:
- OptiCut: grupim i rreshtave me të njëjtin material para optimizimit të ndarë për çdo material.
- SketchCut PRO: bashkim projektesh/porosish me të njëjtin material dhe optimizim i përbashkët; remnants mund të priten para pllakave të reja.
- testt.pdf: një pllakë mban shumë pjesë të të njëjtit material sipas optimizimit.

Regression test v5.5.2:
- dy panele solid #F4F4F4 me emra AJ_BODY_WHITE dhe AJ_SHELF_WHITE -> i njëjti group key: PASS
- oak.jpg dhe walnut.jpg me të njëjtin substrat -> group keys të ndryshme: PASS
- 6 pjesë test në pllakë 2800x2070, kerf 4, trim 10 -> 1 pllakë / 6 pjesë / 0 overflow: PASS
