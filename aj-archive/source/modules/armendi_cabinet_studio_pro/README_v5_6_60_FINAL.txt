ARMENDI CABINET STUDIO PRO v5.6.60 — PHYSICAL MATERIAL NESTING MERGE FIX

Rregullim i optimizimit të pllakave:
- Pjesët me të njëjtin MATERIAL REAL + finish/dekor + trashësi bashkohen në të njëjtin grup nesting.
- Suffix-et e rolit në emrat e materialeve (_Bottom, _Top, _Shelf, _Divider, _Front, _Back, _Side etj.) nuk krijojnë më pllaka të veçanta.
- Shembull: AJ_Iverpllak melamin_Bardhë W1000_Bottom dhe ..._Shelf -> një material fizik kur trashësia është e njëjtë.
- MDF/HDF/Iverpllak ose materialet/dekoret realisht të ndryshme nuk bashkohen verbërisht vetëm pse kanë të njëjtën ngjyrë.
- Texture path + emri bazë fizik përdoren për materialet me teksturë.
- Materialet solid përdorin emrin bazë fizik + RGB.
- Filtri i materialit, Nesting, BOM dhe raporti i materialeve përdorin të njëjtin identitet fizik.
- Nuk ndryshohen Garderoba PRO, GOLA, kolonat, Cut List geometry, XML/Biesse export apo paneli i editorëve.
