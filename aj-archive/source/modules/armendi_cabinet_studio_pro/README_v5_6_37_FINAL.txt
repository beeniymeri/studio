ARMENDI CABINET STUDIO PRO v5.6.37 — UNIFIED EDITOR PARITY STANDARD / GOLA

Rregullimi kryesor:
- Editorët modularë përdorin të njëjtën logjikë për korpuset standarde dhe GOLA.
- GOLA trashëgon zonat teknike të pajisjeve nga source_code i modelit standard.
- Te kolonat furrë + mikrovalë GOLA krijohen vetëm volume teknike të fshehura ApplianceVolume; nuk shtohet pajisje e dukshme.
- Editor i Kolonës për GOLA tani duhet të ketë të njëjtat fusha si standardi: Dera poshtë, Furra/hapësira, Mikrovala/hapësira, ngritja e derës lart, Dera lart AUTO.
- Modelet ekzistuese GOLA riparohen automatikisht kur hapet një editor modular: source_code lidhet me template-in standard dhe krijohen zonat teknike që mungojnë.
- U hoq dega vizuale e veçantë e Handle Editor që ndryshonte UI vetëm pse source ishte GOLA.

Target i raportuar nga përdoruesi:
- Standard OM-TALL-600: 645 / 585 / 380 / 467 mm.
- GOLA G25-OM-560-WHITE -> source OM-560: të njëjtat zona 645 / 585 / 380 / 467 mm.

Kufizim validimi:
- U kryen kontrolle statike të source-it, JSON/JS/Ruby dhe mapping-ut të 4,500 modeleve GOLA.
- SketchUp runtime nuk mund të ekzekutohet në këtë ambient; kërkohet test real pas instalimit.
