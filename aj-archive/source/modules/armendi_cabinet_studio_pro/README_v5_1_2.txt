ARMENDI CABINET STUDIO PRO v5.1.2 — GLOBAL MATERIAL SYNC HOTFIX

RREGULLIME KRYESORE
- Material Editor PRO nuk e mbështjell më listën e materialeve si një element të vetëm.
- Të gjitha materialet që vijnë nga Biblioteka Globale / Material Finder shfaqen 1:1 në editor.
- Folderët dhe linked folders ruhen si lista reale dhe shfaqen me numër korrekt.
- Preview / thumbnail vazhdon me direct URI + Base64 fallback.
- Aplikimi nga Material Editor zgjidh materialin direkt nga e njëjta listë e editorit, përfshirë materialet ROOT/Component Finder.
- Rolet: Korpus, Derë/Front, Shpinë, Cokëll, Panel anësor, GOLA.
- Horizontal / Vertikal / Stretch / Real Scale ruhen.

Shkaku i bug-ut 1/1:
JavaScript përdorte Array(d.materials), që krijonte një array me një element (array-in e plotë brenda).
Tani përdoret Array.isArray(d.materials) ? d.materials : [].
