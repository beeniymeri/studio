ARMENDI CABINET STUDIO PRO v5.6.63
MACHINE EXPORT HUB V2 — CUT RITE PTX + MULTI-SAW PROFILES

QËLLIMI
Ky version heq idenë e një CSV-je universale për të gjitha sharrat. Çdo familje ka workflow të vet dhe profili i eksportit zgjedh formatin/bridge-in përkatës.

HOMAG / HOLZMA — CUT RITE
- Default AUTO KONVERTO: HOMAG_CUTRITE_PARTS_BOARDS.ptx
- Pattern Exchange ASCII/Unicode CSV (PTX), strukturë V1.16 / HEADER file version 1.06.
- Përmban: HEADER, JOBS, PARTS_REQ, BOARDS, MATERIALS.
- PTX mban pjesët + pllakat + materialet dhe importohet te Cut Rite me "Parts & Boards - ASCII/Unicode CSV (PTX)".
- CSV mbetet opsional vetëm kur Cut Rite-i ka mapping të konfiguruar.
- .SAW nuk fabrikohet: ai krijohet nga workflow-i HOMAG/CADmatic/Cut Rite i instaluar.

BIESSE — B_OPTI / SELCO / OSI
- XML CutList / optimizer bridge mbetet aktiv.
- XML Link / XML import duhet të jetë aktiv në instalim.
- Program XML direkt me <Program>/<Cut> dhe Chk vendor nuk fabrikohet pa spec/sample të kontrollorit.

HOLZ-HER — CUT CONTROL 2 / EASY-PLAN / OPTI-CUT / OPTI-BASE
- CSV interface është profili i punës.
- Kolonat mund të ndryshojnë sipas konfigurimit; përdor MËSO NGA SAMPLE për mapping 1:1.

SCM — MAESTRO OPTIWISE / CONVERTER CUT
- Cut-list input: CSV.
- PTX është workflow bridge i Converter Cut nga një optimizer i jashtëm; nuk etiketohet si program direkt i sharrës.

GIBEN / SCHELLING / SIGMA
- Profile vendor-bridge janë të listuara.
- Giben AC/AD, Schelling PRV/HPO, Sigma WinCut janë controller/version-specific; nuk fabrikohen pa sample/spec real.

BLUE ELEPHANT / NANXING / KDT / HOLD / CHINA OEM
- Profile Adaptive janë të listuara.
- Për skema jo publike përdor MËSO NGA SAMPLE CSV/TXT.
- Nanxing publikon workflows me CSV/SAW/NXCUT/XML, por skema konkrete varet nga software-i/kontrollori.
- "Radeka" është futur si profil i paidentifikuar China OEM deri sa të kemi modelin/etiketën ose sample real.

SIGURI
Gjithmonë bëj import/simulim me një job test para prerjes reale. Formati i inputit për optimizer nuk është domosdoshmërisht i njëjtë me programin final të kontrollorit të sharrës.
