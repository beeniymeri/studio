ARMENDI CABINET STUDIO PRO v5.6.39 — COLUMN AUTO TOP ABSOLUTE LOCK
Build: 2026-08-30

RREGULLIMI NGA VIDEOJA
- U korrigjua gabimi te kolona GOLA furrë + mikrovalë kur pas Edito kolonën ndryshohej lartësia totale e korpusit.
- Rasti i videos: H 2100 -> 2400 mm, dera poshtë 715 mm, furra 585 mm, mikrovala 380 mm, ngritja e frontit lart 47 mm.
- Në versionin e gabuar dera lart mbetej 350 mm dhe diferenca 300 mm kthehej në boshllëk të gabuar mbi stack-un e pajisjeve.
- Në v5.6.39 dera lart është AUTO absolute dhe merr diferencën e lartësisë: 350 -> 650 mm.

MOTORI I RI
- Pozicioni i stack-ut të furrës/mikrovalës merret si zonë teknike e kyçur.
- Marrëdhënia mes stack-ut dhe frontit të sipërm merret nga modeli standard source_code.
- Skaji i poshtëm i derës lart lidhet me stack-un teknik + offset-in origjinal + ngritjen e zgjedhur.
- Skaji i sipërm i derës lart lidhet me lartësinë totale të korpusit dhe reveal-in origjinal.
- Ndryshimi W/H/D nuk krijon më boshllëk artificial mes mikrovalës dhe derës lart.
- Edhe nëse ekziston një override i vjetër i gjatësisë së frontit, motori absolut e rikthen dimensionin e saktë.

REGRESIONI I RASTIT OM-560
- Source stack top: 1633 mm.
- Dera poshtë 645 -> 715 mm: stack-u ngrihet +70 mm, final stack top = 1703 mm.
- Offset origjinal front/stack = -2 mm.
- Ngritja e zgjedhur = +47 mm.
- Skaji i poshtëm i frontit lart = 1748 mm.
- H=2100: fronti lart = 350 mm.
- H=2400: fronti lart = 650 mm.
- Delta e frontit lart = +300 mm, identike me delta-H të korpusit.

VALIDIM STATIK
- 72 variante GOLA me source appliance u skanuan.
- 20 source familje me pajisje u kontrolluan.
- 16 source tall-column kanë front real AUTO sipër stack-ut dhe kalojnë invariantin delta-H.
- 4 korpuse base oven pa front AUTO sipër nuk futen gabimisht në motorin absolut; përdorin fallback-un ekzistues.
- Ruby syntax: PASS për të gjitha .rb.
- VALIDATION_v5_6_39.json përmban regresionin numerik të videos.

SHËNIM TESTIMI
Ky ambient nuk ekzekuton SketchUp API. Arkivi dhe logjika janë kontrolluar statikisht; testi final vizual duhet bërë në SketchUp me të njëjtin skenar të videos.
