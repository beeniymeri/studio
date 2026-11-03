ARMENDI CABINET STUDIO PRO v5.6.42
BUILD 2026-08-30

FIX KRITIK — EDITO KOMPONENTAT / GOLA COLUMN STATE LOCK

1. Edito Komponentat tani gjen root-in real të korpusit GOLA edhe kur përdoruesi
   është brenda komponentit ose ka selektuar një front/panel të brendshëm.
2. GOLA nuk lejohet më të bjerë në generic Smart Resize në këto raste.
3. Para resize-it të plotë, gjendja e kolonës ruhet dhe i dorëzohet motorit të
   Editorit të Kolonës: dera poshtë, bottom section, furra, mikrovala dhe stack-u
   teknik mbeten absolute.
4. Vetëm fronti i sipërm AUTO / envelope-i i lejuar merr delta-H.
5. Pas rebuild-it Smart Component Editor lidhet me instancën e re dhe nuk mban
   më referencë te komponenti i fshirë.
6. Korpuset standarde vazhdojnë në rrugën ekzistuese; fix-i targeton GOLA.

REGRESION I KONTROLLUAR:
- 72 variante GOLA me appliance source u skanuan.
- OM-560: oven 585 mm, microwave 380 mm ruhen.
- Rasti i videos: lower front 715 / oven 585 / microwave 380 / top raise 47.
  H 2100 -> top front 350 mm.
  H 2400 -> top front 650 mm.

KUFIZIM TESTIMI:
Ruby syntax dhe data/static regression kalojnë. SketchUp runtime API nuk është
në këtë ambient, prandaj testi final vizual duhet bërë brenda SketchUp pas restart-it.
