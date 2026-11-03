ARMENDI CABINET STUDIO PRO v5.6.43
GOLA OVEN+MICROWAVE HARD ABSOLUTE STACK + MICRO FULL-DEPTH SUPPORTS

FIX 1 — GOLA FURRË + MIKROVALË / TOTAL HEIGHT
- Ndryshimi i H total nuk përdor më proportional scale për stack-un e pajisjeve.
- Dera poshtë mbetet absolute.
- Supportet e furrës/mikrovalës mbeten absolute.
- Hapësirat teknike të furrës/mikrovalës mbeten absolute.
- Vetëm fronti më i sipërm merr delta-H.
- SideLeft/SideRight/Back ndjekin H total; Top vetëm zhvendoset me delta-H.
- Profili vertikal GOLA zgjatet vetëm me delta-H.

FIX 2 — GOLA VETËM MIKROVALË / SUPPORT DEPTH
- ApplianceSupportBottom dhe ApplianceSupportTop marrin thellësinë e plotë të korpusit.
- Thellësia ndjek D aktual të korpusit; nuk mbetet më 300 mm nga template-i historik.
- Cut List/Nesting lexon dimensionin final nga gjeometria e rindërtuar.

VALIDATION
- 16 variante GOLA oven+microwave të identifikuara dhe verifikuara.
- 18 variante GOLA microwave-only të identifikuara dhe verifikuara.
- Ruby syntax: OK për të gjithë fajllat .rb.
- RBZ ZIP integrity: verifikohet në paketim.
