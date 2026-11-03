ARMENDI CABINET STUDIO PRO v5.5.5 — MATERIAL SHEET + EDGE EDITOR + FAST FINAL

Ndërtuar mbi: v5.5.4 PROJECT MATERIAL PROFILE

RREGULLIMET KRYESORE
1. FORMAT PLLAKE SIPAS MATERIALIT
- Në Nesting mund të ruhet format i veçantë i pllakës për material/dekor dhe trashësi.
- Shembull: MDF 18 mm = 2800x2070; MDF 22 mm = format tjetër; HDF/Iverpllakë format tjetër.
- Ka profile të ruajtura dhe Custom; profili i materialit ka prioritet ndaj formatit global.
- Filtrat Material / Tip materiali / Trashësi përdoren për optimizim të veçantë.

2. TRASHËSIA KONSTRUKTIVE E PANELIT
- Presets: 16 / 18 / 19 / 22 mm + Custom 6–60 mm.
- Opsioni ekziston si gjatë vendosjes së korpusit ashtu edhe në editorin parametrik.
- Korpusi rindërtohet realisht me trashësinë e zgjedhur duke ruajtur dimensionet e jashtme.
- Fronti, shpina, xhami, GOLA dhe hardware mbeten sipas profileve të tyre të veçanta.
- Cut List / Nesting marrin trashësinë fizike të re.
- Mbështetje edhe për korpuset GOLA dhe Component Finder / Smart Resize.

3. EDITOR KANTIMI PRO — MULTI SELECT
- Hapet nga Cut List.
- Shfaq pjesët dhe lejon selektim të shumë pjesëve.
- Kantim Sipër / Poshtë / Majtas / Djathtas.
- Pa kant / ABS 0.4 / 1 / 2 mm / ABS / Custom.
- Material/kod dhe trashësi e kantit.
- Shortcut për 4 anë dhe heqje të kantimit.
- Backend rindërton çdo korpus vetëm një herë; rifreskimi i UI bëhet vetëm një herë pas batch-it.

4. PRINT / PDF I PRODHIMIT
- Buton i veçantë: Lista e prerjes PDF.
- Raporti i plotë Cut List + Nesting ka faqen e rezultateve, listën e pjesëve dhe faqe grafike për çdo pllakë.
- Për çdo pllakë llogariten veçmas sipërfaqja e përdorur, rendimenti, humbja dhe gjatësia e prerjeve.
- Raporti ruan materialin, trashësinë, dimensionin e pllakës dhe shenjat e kantimit.

5. PERFORMANCA
- Cut List cache përdoret kur nuk ka ndryshim në model.
- Nesting nuk rikalkulohet automatikisht kur inputet dhe parametrat janë identikë.
- UI merr kohë për repaint para kalkulimit të rëndë të nesting-ut.
- Profilet e pllakave ruhen lokalisht dhe lexohen direkt sipas materialit.
- Kantimi multi-select shmang rifreskimin e UI pas çdo pjese/korpusi.

VALIDIMI PARA PAKETIMIT
- Ruby syntax: OK për të gjithë fajllat .rb.
- JavaScript inline syntax: OK.
- Struktura RBZ kontrollohet me unzip -t pas paketimit.

SHËNIM TESTIMI
Validimi statik dhe integriteti i paketës janë bërë këtu. Testi final i sjelljes brenda SketchUp duhet bërë në një kopje të projektit para përdorimit në prodhim, sidomos për modele të personalizuara/GOLA me gjeometri jo standarde.
