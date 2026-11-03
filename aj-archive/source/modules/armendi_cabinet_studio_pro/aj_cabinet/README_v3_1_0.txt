AJ CABINET PRODUCTION SYSTEM v3.1.0
====================================

RREGULLIME KRITIKE LAYOUT
- Fix për: ArgumentError: Model must be saved before copying.
- Nëse modeli nuk është ruajtur, ruhet automatikisht si SKP i Production Set para LayOut.
- Nëse save_copy dështon, përdoret save + file copy fallback.
- Production Set i fundit ruhet edhe në SketchUp preferences dhe mund të gjendet pas rihapjes.
- Hap folderin LayOut direkt nga sistemi.
- A4/A3/A2/A1 + Landscape/Portrait + PDF ON/OFF.
- Shtohen faqet Indeksi i korpuseve dhe ABS/Kantimi.

GOLA
- Modelet ekzistuese NUK ndryshohen.
- Shtohen AJ L Classic, AJ L Slim dhe AJ L Deep në të njëjtën databazë/drop-list.
- Preview hover tregon formën L para përzgjedhjes.
- Ndërrimi i sistemit GOLA rindërton seksionin L real në SketchUp.

Version: 3.1.0
