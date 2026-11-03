AJ CABINET PRODUCTION SYSTEM FOR SKETCHUP v1.9.1
=================================================

KORRIGJIM KRITIK — bazuar në G25-BZ-300-1D-ANOD .SKP të përdoruesit.

1. BOSHTET E KORPUSEVE NORMALE
- Katalogu normal përdor X = gjerësi, Y = thellësi, Z = lartësi.
- Këmbët, coklla dhe panelet anësore tani përdorin të njëjtat boshte.
- Coklla shtrihet në X përgjatë gjerësisë dhe futet mbrapa në Y sipas setback-ut.

2. DOREZAT
- 50 modele mbeten aktive.
- Doreza projektohet në anën e jashtme të frontit (Y negativ).
- Nëse një stil nuk krijon gjeometri, sistemi vendos automatikisht një dorezë lineare fallback, që ON nuk të mbetet pa dorezë.
- Dorezat ruhen si Hardware dhe nuk futen në Nesting.

3. GOLA — ORIENTIM SIPAS REFERENCËS SKP
- Biblioteka GOLA përdor X = thellësi, Y = gjerësi, Z = lartësi.
- Profili horizontal ekstrudohet përgjatë Y (gjerësisë), jo përgjatë thellësisë.
- Upper: 57.6 mm lartësi × 24.5 mm thellësi; pozicioni Z merret nga GOLA WEB i JSON-it/referencës.
- Central: 73 mm lartësi × 26 mm thellësi.
- Seksioni është vertikal në prerjen e anësores dhe del në X negativ përpara front-plane, si referenca.
- Korpuset e vjetra rindërtohen me motorin e ri.

4. MODELE
- 3,479 korpuse standarde.
- 4,500 korpuse GOLA (2,500 ekzistuese + 2,000 variante të reja).
- Gjithsej: 7,979 modele.

SHËNIM
Testi final vizual duhet bërë brenda SketchUp-it. Ky build nuk pretendon se e ka ekzekutuar SketchUp-in në ambientin e ndërtimit; janë bërë kontrolle statike, sintaksore dhe të databazës.
