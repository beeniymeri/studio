# AJ CNC Studio v1.7.1 — Minifix Mouse + Physical Edge Bore + Live Simulation

## Objektivi
Ky build vazhdon nga v1.7.0 dhe fokusohet vetëm te defekti kritik i SMART MINIFIX: klikimi me maus duhet të lidhet me panelin fizik të SketchUp-it, të ruajë CAM + EDGE_BORE + MATE_PILOT si një lidhje, dhe shpimi horizontal në edge të shihet/simulohet qartë.

## Shkaku kryesor i gjetur
Në disa korpuse, rreshti i prodhimit/BOM ekzistonte pa lidhje të sigurt me Group/Component-in fizik të panelit. Kjo bënte që një klik CNC të mund të ruhej vetëm në registry të korpusit ose të bëhej ambiguoz kur disa pjesë kishin të njëjtin kod. UI gjithashtu identifikonte pjesën vetëm me `pid + code`, prandaj dy pjesë me kod të njëjtë nuk dalloheshin mirë.

## Riparimet
- Shtuar resolver `row -> physical entity`: persistent entity id -> code exact -> role + dimension conservative match.
- Match-i ambiguoz refuzohet; sistemi nuk shkruan operacion në panelin e gabuar.
- `entity_pid` dërgohet në UI dhe ruhet në payload-in e pjesës.
- Selektimi i pjesëve dhe panelit çift për Minifix bëhet `pid + code + entity_pid`.
- Registry fallback përdor çelës më unik (`code + role + dimensions`) dhe migron entry-t e vjetër sipas kodit.
- SMART MINIFIX verifikon pas shkrimit që çdo `Connection ID` ka 3 role: `CAM_HOUSING`, `EDGE_BORE`, `MATE_PILOT`.
- Backend kthen menjëherë host + target të rifreskuar; UI i vizaton pa pritur refresh-in e plotë.
- 2D CAD ka `EDGE DETAIL` me seksion të trashësisë, Ø, depth dhe T/2.
- 3D paraqet tunelin horizontal EDGE -> CAM dhe gjatë PLAY gjatësia e shpimit rritet sipas fazës CUT.
- Pjesët me kod të njëjtë mund të zgjidhen veçmas kur kanë entity PID të ndryshëm.

## Sjellja e kërkuar
1. Zgjidh host panelin.
2. Zgjidh panelin çift.
3. Aktivizo `VENDOS 1 ME MAUS` ose `VENDOS DISA`.
4. Kliko në 2D CAD.
5. Duhet të shfaqen menjëherë CAM në faqe + hyrja në EDGE + detail i shpimit horizontal.
6. Pas ruajtjes, `persisted_roles` duhet të përmbajë të tria rolet.
7. Në SIMULIM 3D, EDGE_BORE duhet të kryhet si shpim horizontal nga skaji drejt CAM-it.

## Çfarë është testuar këtu
- Ruby syntax për të gjithë 57 fajllat `.rb`.
- JavaScript syntax për UI CNC.
- Duplicate HTML IDs = 0.
- Prania e resolver-it fizik, entity-aware selection, 3/3 persistence check, immediate UI merge, EDGE DETAIL dhe live 3D edge animation.
- Integriteti i paketimit kontrollohet pas krijimit të RBZ/ZIP.

## Kufiri i testimit
Nuk mund të ekzekutohet runtime i SketchUp `UI::HtmlDialog` dhe modeli real i korpusit në këtë ambient. Prandaj testi përfundimtar është: instalim në SketchUp, krijim i një Minifix-i me maus dhe kontroll që paneli real mban 3 operacionet pas save/reload.
