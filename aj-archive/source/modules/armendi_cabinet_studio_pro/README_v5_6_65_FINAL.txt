ARMENDI CABINET STUDIO PRO v5.6.65
Build: 2026-09-06

NDRYSHIMET KRYESORE
1. HAPJA NGA POZITA E MENTEShave — 4 DREJTIME
   - Mentesha MAJTAS  -> dera hapet majtas.
   - Mentesha DJATHTAS -> dera hapet djathtas.
   - Mentesha LART -> dera hapet përpjet.
   - Mentesha POSHTË -> dera hapet teposhtë.
   - Editor Mekanizmash ruan anën direkt te fronti dhe animacioni Hap/Mbyll e përdor si burim primar.
   - Boshti i rrotullimit llogaritet edhe për fronte të rrotulluara ku gjerësia mund të jetë në X ose Y.

2. ETIKETA INDUSTRIALE ME CODE 128
   - Çdo pjesë e prerë merr barkod Code 128.
   - Çdo kopje fizike merr BARCODE_ID unik me projekt + pozicion + kod pjese + numër kopjeje.
   - Etiketa shfaq dimensionet, materialin, kantimin, operacionet, fibrën dhe barkodin.

3. LIDHJA E BARKODIT ME EKSPORTET E MAKINERIVE
   - Generic Machine CSV përmban BARCODE_PREFIX.
   - Cut List CSV përmban BarkodPrefix.
   - CNC JSON përmban barcode_prefix dhe piece_barcodes për çdo kopje.
   - Çdo paketë Machine Export gjeneron BARCODE_MAP.csv me një rresht për çdo pjesë fizike.
   - Learn From Sample njeh kolona barcode/barcode_id/barkod kur software-i i makinës i përdor.

SHËNIM I RËNDËSISHËM PËR MAKINERITË
Barkodi dhe BARCODE_MAP sigurojnë identifikim konsistent të pjesës. Skanimi automatik direkt në kontrollorin e makinës varet nga software-i/opsioni i skanerit të prodhuesit dhe mapping-u i instalimit real.
