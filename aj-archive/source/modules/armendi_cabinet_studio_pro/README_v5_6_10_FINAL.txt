ARMENDI CABINET STUDIO PRO v5.6.10 — STRUCTURE EDITOR PHYSICAL FIX

Rregullimi kryesor:
- Editor Tavan / Fund mbetet editor i veçantë.
- FUND -> MES ANËSOREVE tani resize bëhet sipas boshtit LOKAL real të panelit që korrespondon me boshtin e gjerësisë së korpusit.
- FUND -> NËN ANËSORET përdor gjerësinë e jashtme dhe shkurton/ngre anësoret vetëm sa trashësia e fundi.
- TAVAN -> MES / MBI përdor të njëjtin motor fizik.
- Nuk bëhet Scale i gjithë korpusit.
- Thellësia dhe trashësia e paneleve të zgjedhura nuk ndryshohen nga ndryshimi MES/MBI/NËN.
- Pas aplikimit bëhet verifikim fizik i bounds. Nëse paneli nuk arrin targetin, operacioni anulohet në vend që të raportohet gabimisht si sukses.
- Për korpuset AJ Cabinet, part_overrides_json sinkronizohet me dimensionet e reja reale të katër paneleve strukturore për raportet/Cut List.

Kufizim testimi:
Ky build është kontrolluar statikisht për Ruby/JSON dhe paketim. Runtime i SketchUp duhet testuar në një kopje të projektit para prodhimit.
