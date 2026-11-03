ARMENDI CABINET STUDIO PRO v5.6.38 — GOLA COLUMN INDUSTRIAL HEIGHT LOCK
Build: 2026-08-30

RREGULLIMI KRYESOR
- Korpuset GOLA me furrë, mikrovalë dhe frigorifer nuk e shkallëzojnë më gjithë stack-un vertikalisht kur ndryshohet lartësia totale.
- Sjellja vertikale merret nga source_code standard dhe dv.h i modelit burim.
- Pjesët fikse mbeten fikse: dera poshtë, ndarjet/supportet e pajisjeve dhe zonat teknike të furrës/mikrovalës.
- Vetëm pjesët që duhet të marrin delta-H ndryshojnë: anësoret/shpina, tavani dhe dera lart AUTO.
- Profili GOLA vertikal merr vetëm diferencën e lartësisë dhe ruan offset-in e poshtëm.

SHEMBUJ STATIKË NË H=2400 mm
FR-560 GOLA:
- dera poshtë = 715 mm (fikse)
- dera e mesit = 1055 mm (fikse)
- dera lart AUTO = 620 mm
- tavani = 2382–2400 mm

OM-560 GOLA:
- dera poshtë = 645 mm (fikse)
- support furre = 632–650 mm (fikse)
- furra = 585 mm (fikse, technical placeholder)
- mikrovala = 380 mm (fikse, technical placeholder)
- supportet sipër = fikse
- dera lart AUTO = 767 mm
- tavani = 2382–2400 mm

VALIDIM
- 72 variante GOLA me appliance source_code u kontrolluan.
- 650 pjesë të dukshme u hartëzuan me dv.h nga modeli standard.
- 0 dështime në invariantet fixed / top-anchored / stretch.
- Ruby/JSON/JavaScript dhe arkivi kontrollohen statikisht para paketimit.

SHËNIM
Ky ambient nuk ekzekuton SketchUp. Testi final vizual/fizik duhet bërë në SketchUp me një korpus real, sidomos 2100 -> 2400 mm.
