ARMENDI CABINET STUDIO PRO v5.6.18
CNC FRONT — ENGRAVED GROOVE FIX

- Rregulluar gabimi runtime: Sketchup::Entities nuk përdor më .empty? në CNC Front Generator.
- Aplikimi i modelit CNC nuk ndalet më në kontrollin e gjeometrisë.
- Modelet CNC tani paraqiten si kanale/frezime të futura në planin e frontit, jo si reliev i ngritur.
- Modeli 199: Vija CNC Vertikale të Dendura — 27 kanale, margin adaptiv rreth 8 mm, gjerësi rreth 1.8 mm, thellësi nominale 1.2 mm.
- Modeli 200: Vija CNC Horizontale të Dendura.
- Të gjitha 200 modelet mbeten parametrike sipas dimensionit real të derës/frontit.
- Ruhet metadata cnc_toolpath_mode=ENGRAVED_GROOVE dhe cnc_groove_depth_mm.

Shënim testimi:
Ky ambient nuk ekzekuton SketchUp runtime. Janë kryer kontrolle statike Ruby/JSON/JavaScript dhe simulim parametrik për front 496 x 716 mm.
