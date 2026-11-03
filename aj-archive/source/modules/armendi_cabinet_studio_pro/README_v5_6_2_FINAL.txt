ARMENDI CABINET STUDIO PRO v5.6.2 — HINGE RIGHT-SIDE AXIS FIX
Armend Jetishi Edition — Ferizaj, Kosovë

RREGULLIMI KRYESOR
- Rregulluar vendosja e menteshave për dyer me hapje DJATHTAS.
- Dera 1.1 Majtas dhe Dera 1.2 Djathtas tani përdorin skajin real horizontal të secilës derë.
- Nuk përdoret më gjerësia e korpusit si koordinatë e thellësisë për pllakën e montimit.
- Boshti i frontit zbulohet automatikisht: mbështet korpuse standarde dhe mastera/GOLA të rrotulluar.
- Kupa e menteshës përdor cup_diameter + cup_edge_distance nga preset-i kur janë të disponueshme.
- Pllaka e montimit lidhet me SideLeft / SideRight reale dhe vendoset afër frontit, jo prapa korpusit.
- Metadata target_part dhe hinge_side ruhen për animim/BOM.

NUK JANË PREKUR
- Motori i trashësisë së paneleve GOLA v5.6.1.
- Nesting/optimizeri.
- Editor Kantimi.
- Materialet dhe profilet e dimensioneve të pllakave.
- Hap/Mbyll korpusin, sirtarët dhe AVENTOS.

VALIDIM STATIK
- Ruby syntax kontrolluar për gjithë skedarët .rb.
- Arkiva RBZ kontrollohet me unzip -t.
- Kontroll matematikor i një korpusi standard 800 mm / 2 dyer:
  Dera majtas: mentesha afër skajit majtas; plate te SideLeft.
  Dera djathtas: mentesha afër skajit djathtas; plate te SideRight dhe në zonën e përparme të thellësisë.

Shënim: runtime në SketchUp duhet testuar në instalimin real të përdoruesit.
