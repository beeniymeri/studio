ARMENDI CABINET STUDIO PRO v5.6.5 FINAL
GOLA COLUMN FRONT SAFE + PANEL APPLY
Build date: 2026-08-27

RREGULLIMET KRYESORE
1. Kolona FURRË + MIKROVALË / GOLA
- Heqja ose riaktivizimi i GOLA-s nuk duhet të zvogëlojë më derën lart.
- Dimensionet AUTO të editorit të kolonës nuk ruhen më si dimensione manuale të panelit.
- U shtua migrim i sigurt për projektet e v5.6.3/v5.6.4: dimensionet AUTO të vjetra hiqen vetëm nga frontet e identifikuara nga metadata e kolonës.
- Dimensionet manuale të panelit mbrohen me geometry_override=true dhe nuk fshihen.
- APLIKO GOLA tani ekzekutohet si një veprim i vetëm (status + sistem + finish), jo si dy callback-e konkurruese.

2. EDITORI I PANELIT / FRONTIT
- Nën Gjatësi / Gjerësi / Trashësi u shtua butoni:
  APLIKO / RUAJ DIMENSIONET NË PANEL
- Butoni aplikon realisht dimensionet në pjesën e zgjedhur dhe i ruan për rindërtimet e ardhshme.
- Butoni ekzistues u emërtua qartë: RUAJ TË GJITHA NË PANEL.

3. SIGURIA E KOLONËS
- Dera poshtë / furra / mikrovala / dera lart AUTO vazhdojnë me total height LOCK.
- Fronti lart kompensohet vetëm një herë nga motori i kolonës.
- GOLA ON/OFF nuk duhet të krijojë kompensim të dytë.

TESTIMI
- Ruby syntax: 26/26 OK.
- JSON parse: 8092/8092 OK para shtimit të këtij validation file.
- JavaScript në HTML: 10 scripts OK.
- Kontroll strukturor për scrub AUTO, manual geometry override, Panel Apply dhe GOLA atomic apply: OK.

SHËNIM
SketchUp runtime nuk është i disponueshëm në ambientin e paketimit. Para prodhimit testoni në një kopje projekti: kolonë furrë+mikrovalë, GOLA Aktive -> Pa GOLA -> Aktive, dhe një panel me ndryshim dimensioni.
