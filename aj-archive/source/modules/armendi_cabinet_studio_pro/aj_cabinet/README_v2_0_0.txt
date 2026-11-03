AJ CABINET PRODUCTION SYSTEM FOR SKETCHUP v2.0.0
GLOBAL FACTORY / WARDROBES / HARDWARE / NESTING
=================================================

KRYESORE
- 3,486 korpuse standarde (përfshirë 7 mastera realë SKP të dollapëve të dhomës së gjumit).
- 4,500 korpuse GOLA.
- 7,986 modele gjithsej në katalog.
- 50 modele dorezash.
- 10 familje profile GOLA të zgjedhshme; Standard Clean mbetet default.
- 40 preset/familje menteshash, 70 sisteme sirtarësh/shinash, 43 mekanizma (153 gjithsej).

DOLLAPËT E DHOMËS SË GJUMIT
- 7 skedarët .SKP të përdoruesit ruhen si mastera origjinalë brenda plugin-it.
- Plugin-i kontrollon SHA-256 para ngarkimit.
- Gjeometria master nuk shkallëzohet automatikisht, për të mos deformuar trashësitë/pajisjet.
- Pjesët klasifikohen për Cut List/BOM me metadata AJ Cabinet; klasifikimi automatik i masterëve është heuristik kur SKP nuk ka emërtime të plota të pjesëve.

DOREZAT
- ON/OFF, model, finish, pozicion, distancë nga skaji dhe gjatësi manuale.
- Rrotullim 0° / 90° / 180° / 270° nga butonat në editorin kryesor dhe Quick Editor.
- Dorezat ruhen si komponentë realë SketchUp dhe si hardware për BOM/raporte; nuk futen në nesting të pllakave.

GOLA
- 10 forma/profil-sisteme AJ të zgjedhshme.
- Ndryshimi i modelit rindërton seksionin teknik dhe prerjen/notch-in përkatës.
- Finish-i/ngjyra është e pavarur nga forma.
- GOLA/alumini nuk futet në nesting të pllakave; optimizohet veç si profil linear.

MATERIALET
- Import JPG/JPEG/PNG me folder komplet sipas prodhuesit/koleksionit.
- Fshi materialin, Fshi folderin e zgjedhur, ose Fshi të gjithë folderët e përdoruesit.
- 10 ngjyra default ruhen dhe nuk fshihen nga komandat e folderëve.
- Material teknik + dekor/ngjyrë reale SketchUp + trashësi ruhen të ndara.
- Materiale të ndara për korpus/front/shpinë/banak/cokëll/panel anësor/GOLA.

HARDWARE GLOBAL
- Databazë familjesh/preset-esh nga prodhues të ndryshëm ndërkombëtarë.
- Çdo preset ruan prodhues, familje/model, vend (kur dihet), burim dhe status verifikimi.
- Preset-et pa dimensione të verifikuara nuk duhet të përdoren si skemë finale CNC pa zgjedhur artikullin konkret.
- Preview-t në plugin dhe raport janë skema origjinale AJ Cabinet, jo foto pronësore të prodhuesve.

NESTING / OPTIMIZIM
- Grupim sipas substratit + dekorit/materialit real SketchUp + trashësisë.
- Ngjyra e pllakës në preview ndjek ngjyrën reale të grupit/materialit.
- MaxRects + Guillotine, disa heuristika/renditje, auto maksimum, rotacion 90°, fibër, mos-rrotullo, kerf dhe trim nga 4 anët.
- T/B/L/R të kantimit shfaqen mbi panel.
- CSV ruan projektin, korpusin, panelin, pllakën, X/Y, dimensionet, rotacionin, rendin e prerjes, materialin/dekorin/ngjyrën/trashësinë dhe kantet.

RAPORTE / EKSPORTE
- Cut List CSV
- BOM CSV
- CNC JSON V2
- Etiketa panelesh
- Optimizim linear GOLA CSV
- Raport Nesting
- Raport ABS
- Raport Montimi
- Raport Paketimi
- Raport Prodhimi
- Raport Hardware/Mekanizma me preview skematik
- Raport Materiale/Dekore
- Raport Operacione CNC
- DXF universal 2D për outline panelesh
- Project JSON / Backup

MAKINERITË
DXF/CSV/JSON janë formate universale/intermediate. Për Biesse, HOMAG, SCM, Felder ose makineri të tjera që kërkojnë format pronësor, duhet postprocesor i dedikuar dhe testim me dokumentacionin e makinës; plugin-i nuk falsifikon formate pronësore.

INSTALIMI
SketchUp > Extension Manager > Install Extension > zgjidh RBZ.
Pastaj Extensions > AJ Cabinet Production System > Hap sistemin.
