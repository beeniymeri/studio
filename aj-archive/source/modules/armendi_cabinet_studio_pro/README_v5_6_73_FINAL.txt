ARMENDI CABINET STUDIO PRO v5.6.73
Build: 2026-09-07

Ndryshimet kryesore:
1. Library Studio / GOLA: rregulluar gabimi "reference to deleted Group" gjatë Insert të korpuseve GOLA virtuale. Pas Group#to_component kodi nuk prek më referencën e fshirë dhe variabla e pozicionimit të GOLA appliance është unifikuar.
2. Edito Sirtarët GOLA PRO: editor i dedikuar për frontet e korpuseve GOLA horizontale.
   - DERË / SIRTAR për çdo front.
   - Lartësi fronti manuale ose AUTO për frontin që mbush hapësirën e mbetur.
   - GOLA sipër ON/OFF për çdo rresht.
   - Preset "2 sirtarë + derë poshtë / 2 GOLA": GOLA sipër + GOLA mbi derën e poshtme, pa GOLA mes dy sirtarëve të sipërm.
   - Hapje GOLA upper/central dhe fuga normale të editueshme.
3. Mekanizmat e sirtarit:
   - zgjedhje nga katalogu ekzistues;
   - lartësia e anësores, trashësia e anësores/fundit, thellësia dhe zbritjet të editueshme;
   - TANDEMBOX/LEGRABOX/MERIVOBOX dhe sistemet e klasifikuara metalike: në Cut List/Nesting gjenerohet vetëm fundi prej druri; anësoret trajtohen si hardware;
   - sistemet me kuti druri: fund + dy anësore + shpinë.
4. Shinat e sirtarit janë korrigjuar në boshtet kanonike X=gjerësi / Y=thellësi.
5. Frontet, notch-et e anësoreve dhe profilet GOLA përdorin të njëjtin plan. Çaktivizimi i një GOLA nuk lë notch/profil të vjetër pas.

Shënim teknik:
Parametrat e zbritjeve për sistemet e prodhuesve janë të editueshëm. Databaza ekzistuese shënon disa dimensione si jo të verifikuara për artikullin final; kontrollo artikullin/manualin e mekanizmit para CNC final.

Kontrolle statike të build-it:
- 30 Ruby files: syntax OK.
- drawer_gola_editor.html JavaScript: syntax OK.
- index.html JavaScript: syntax OK.
- testi i layout-it 3 fronte / 2 GOLA: OK.
