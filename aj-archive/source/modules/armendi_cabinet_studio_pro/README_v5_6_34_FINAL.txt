ARMENDI CABINET STUDIO PRO v5.6.34
CNC FRONT — PROJECT BATCH + ADAPTIVE PHYSICAL PITCH

Ndryshimet kryesore:
1. CNC Front Generator tani lexon të gjitha korpuset AJ Cabinet në dizajn dhe liston frontet e gjithë projektit.
2. Butona të rinj të scope-it në editor:
   - KORPUSI AKTUAL
   - KREJT DIZAJNI
   - ASNJË
   Modeli i njëjtë CNC mund të aplikohet në të gjitha frontet e selektuara nga shumë korpuse në një operacion.
3. Aplikimi multi-korpus është transaksional: nëse një front dështon, operacioni SketchUp abortohet që projekti të mos mbetet gjysmë i aplikuar.
4. Modelet me vija/lamela përdorin ADAPTIVE PHYSICAL PITCH. Numri i vijave nuk është më fiks për çdo gjerësi dere.
   - Referencë katalogu: 595 mm gjerësi / 716 mm lartësi.
   - Pitch-i fizik derivon nga modeli referencë.
   - Fronti i ngushtë merr më pak vija; fronti i gjerë merr më shumë; hapësira mes tyre mbetet praktikisht e njëjtë.
5. Modeli 199 (27 vija në referencë 595 mm, inset 8 mm):
   - 300 mm front -> 13 vija, pitch ~20.286 mm
   - 346 mm front -> 15 vija, pitch ~20.625 mm
   - 595 mm front -> 27 vija, pitch ~20.679 mm
   - 800 mm front -> 37 vija, pitch ~20.632 mm
6. Gjerësia e kanalit dhe inset-et e modeleve të përsëritura ruhen si dimensione fizike nominale (me clamp sigurie për fronte shumë të vogla), jo si scale i verbër.
7. Fronti ruan metadata cnc_adaptive_pitch dhe cnc_pattern_repeat_json për count/pitch/inset real pas aplikimit.

Kufizim testimi:
SketchUp runtime nuk është i disponueshëm në ambientin e paketimit. Janë kryer kontrolle statike Ruby/JSON/JavaScript dhe simulime matematikore të pitch/count.
