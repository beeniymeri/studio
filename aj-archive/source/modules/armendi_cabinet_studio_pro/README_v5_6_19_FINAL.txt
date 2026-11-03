ARMENDI CABINET STUDIO PRO v5.6.19
CNC FRONT GENERATOR — SMART FRONT FACE + PHYSICAL ENGRAVE

Ndryshimet kryesore:
- CNC Generator nuk përdor më bbox-in si sipërfaqe frezimi; gjen faqen e madhe ballore të derës/frontit.
- Në koordinatat AJ Cabinet, faqja e jashtme identifikohet nga pozicioni drejt -Y dhe nga normalja reale e faqes.
- Boshti vertikal/gjerësia përcaktohen nga orientimi real i frontit ndaj korpusit, jo vetëm nga renditja e dimensioneve.
- Modelet CNC krijohen si frezim fizik recessed me push/pull në faqen e derës, jo si reliev/listelë mbi edge.
- Modeli 199/200 dhe modelet me vija përdorin të njëjtin model parametrik të preview-it për krijimin e kanaleve.
- Para CNC ruhet backup i gjeometrisë origjinale; aplikimi i modelit tjetër ose HIQ MODELIN rikthen gjeometrinë bazë para frezimit.
- Safety guard: push/pull lejohet vetëm kur zona e ndarë e faqes ka sipërfaqe në intervalin e pritur të kanalit; nuk lejohet kapja e komplet ballinës.
- Thellësia kufizohet sipas trashësisë reale të frontit.

Shënim testimi:
SketchUp runtime nuk është i disponueshëm në ambientin e build-it. Janë kryer kontrolle statike të Ruby/JSON/JavaScript dhe integritetit të paketës; aplikimi real i push/pull duhet testuar në SketchUp.
